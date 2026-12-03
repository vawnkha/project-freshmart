<script setup>
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminToolbar from '@/components/admin/common/AdminToolbar.vue';
import AdminEmptyState from '@/components/admin/common/AdminEmptyState.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';

import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminStatRow from '@/components/admin/common/AdminStatRow.vue';

import { adminAlert, adminConfirm } from '@/services/admin-dialog.service';
import { computed, onMounted, ref, watch } from "vue";
import userService from "@/services/user.service";
import roleService from "@/services/role.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import AdminExportButton from "@/components/admin/common/AdminExportButton.vue";
import { useAuthStore } from "@/stores/user/auth";
import { hasPermission } from "@/utils/permission.util";
import { normalizeId } from "@/utils/id.util";

const authStore = useAuthStore();
const users = ref([]);
const roles = ref([]);
const loading = ref(false);
const currentPage = ref(1);
const pageSize = ref(12);
const keyword = ref("");
const selectedRole = ref("");
const selectedStatus = ref("");
const assigningRoleUserId = ref("");
const failedAvatars = ref(new Set());
const canUpdateUsers = computed(() => hasPermission(authStore, "user:update"));
const canDeleteUsers = computed(() => hasPermission(authStore, "user:delete"));
const canManageRoles = computed(() => hasPermission(authStore, "role:manage"));
const isSelf = (user) => normalizeId(user._id) === normalizeId(authStore.userId);
const canManageAccount = (user) => user.role !== "admin" || authStore.role === "admin";
const isProtectedSelf = (user) => user.role === "admin" && isSelf(user);

function resolveType(role) {
  const matchedRole = roles.value.find((item) => item.code === role);
  if (matchedRole) return matchedRole.name;
  if (role === "admin") return "ADMIN";
  return "Khách hàng";
}

function userInitials(user) {
  const words = String(user.name || user.email || '?').trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : (words[0] || '?').slice(0, 2)).toLocaleUpperCase('vi');
}

function userAvatar(user) {
  return failedAvatars.value.has(normalizeId(user)) ? '' : user.avatar_url || user.avatar || '';
}

function roleBadgeClass(role) {
  if (role === "admin") return "admin-user-role admin-user-role--admin";
  return "admin-user-role admin-user-role--customer";
}

function statusBadgeClass(status) {
  if (status === 'pending') return 'admin-user-status admin-user-status--pending';
  if (status === "blocked")
    return "admin-user-status admin-user-status--blocked";
  return "admin-user-status admin-user-status--active";
}

function statusText(status) {
  if (status === 'pending') return 'Chờ kích hoạt';
  if (status === "blocked") return "Bị khóa";
  return "Hoạt động";
}

async function fetchUsers() {
  loading.value = true;
  try {
    const res = await userService.getAll();
    users.value = res?.data || res || [];
  } catch (error) {
    (await adminAlert(error?.message || "Không thể tải danh sách người dùng"));
  } finally {
    loading.value = false;
  }
}

async function fetchRoles() {
  if (!canManageRoles.value) {
    roles.value = [];
    return;
  }

  try {
    roles.value = await roleService.getRoles();
  } catch (error) {
    roles.value = [];
  }
}

function roleIdForUser(user) {
  return normalizeId(
    user.role_id ||
    roles.value.find((role) => role.code === user.role)?._id ||
    ""
  );
}

async function changeUserRole(user, event) {
  if (!canManageRoles.value || !canManageAccount(user) || isProtectedSelf(user)) {
    (await adminAlert("Ban khong co quyen gan vai tro cho nguoi dung"));
    event.target.value = roleIdForUser(user);
    return;
  }

  const roleId = event.target.value;
  if (!roleId || roleId === roleIdForUser(user)) return;

  assigningRoleUserId.value = user._id;

  try {
    await roleService.assignRoleToUser(user._id, roleId);
    await fetchUsers();
  } catch (error) {
    (await adminAlert(error?.response?.data?.message || "Khong the gan role cho nguoi dung"));
    event.target.value = roleIdForUser(user);
  } finally {
    assigningRoleUserId.value = "";
  }
}

const paginatedUser = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  const end = start + pageSize.value;
  return filteredUsers.value.slice(start, end);
});

async function blockUser(user) {
  if (!canUpdateUsers.value || !canManageAccount(user) || isProtectedSelf(user)) {
    (await adminAlert("Ban khong co quyen cap nhat nguoi dung"));
    return;
  }

  try {
    await userService.updateUser(user._id, { status: "blocked" });
    await fetchUsers();
  } catch (error) {
    (await adminAlert(error?.response?.data?.message || error?.message || "Không thể chặn người dùng"));
  }
}

async function restoreUser(user) {
  if (!canUpdateUsers.value || !canManageAccount(user)) {
    (await adminAlert("Ban khong co quyen cap nhat nguoi dung"));
    return;
  }

  try {
    await userService.updateUser(user._id, { status: "active" });
    await fetchUsers();
  } catch (error) {
    (await adminAlert(error?.response?.data?.message || error?.message || "Không thể khôi phục người dùng"));
  }
}

async function removeUser(user) {
  if (!canDeleteUsers.value || !canManageAccount(user) || isSelf(user)) {
    (await adminAlert("Ban khong co quyen xoa nguoi dung"));
    return;
  }

  if (!(await adminConfirm("Bạn có chắc muốn xóa người dùng này?\n\nDữ liệu sau khi xóa sẽ không thể khôi phục."))) return;

  try {
    await userService.deleteUser(user._id);
    await fetchUsers();
  } catch (error) {
    (await adminAlert(error?.response?.data?.message || error?.message || "Không thể xóa người dùng"));
  }
}

const filteredUsers = computed(() => {
  const q = keyword.value.trim().toLowerCase();

  return users.value.filter((item) => {
    const matchKeyword =
      !q ||
      String(item.name || "")
        .toLowerCase()
        .includes(q) ||
      String(item.email || "")
        .toLowerCase()
        .includes(q) ||
      String(item.phone || "")
        .toLowerCase()
        .includes(q) ||
      String(item.address || "")
        .toLowerCase()
        .includes(q) ||
      String(item.city || "")
        .toLowerCase()
        .includes(q);

    const matchRole = !selectedRole.value || item.role === selectedRole.value;
    const matchStatus =
      !selectedStatus.value ||
      (item.status || "active") === selectedStatus.value;

    return matchKeyword && matchRole && matchStatus;
  });
});

const totalUsers = computed(() => users.value.length);
const totalAdmins = computed(() => users.value.filter(item => item.role === 'admin').length);
const totalCustomers = computed(() => users.value.filter(item => item.role !== 'admin').length);
const totalBlocked = computed(() => users.value.filter(item => item.status === 'blocked').length);

watch([keyword, selectedRole, selectedStatus], () => {
  currentPage.value = 1;
});

watch(filteredUsers, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) {
    currentPage.value = maxPage;
  }
});

async function initialize() {
  await Promise.all([fetchUsers(), fetchRoles()]);
}

onMounted(initialize);
</script>

<template>
  <div class="users-page">
    <AdminStatRow class="admin-stat-row--users" :items="[
        { label: 'Tổng người dùng', value: totalUsers },
        { label: 'Admin', value: totalAdmins },
        { label: 'Khách hàng', value: totalCustomers },
        { label: 'Bị khóa', value: totalBlocked },
      ]" />
    <AdminPanel class="admin-panel--users" aria-labelledby="users-heading">
      <AdminPanelHeader class="users-header" unstyled as="header">
        <div>
          <h1 id="users-heading">Danh sách tài khoản</h1>
          <p>Tìm kiếm và quản lý tất cả người dùng trong hệ thống.</p>
        </div>
        <div class="admin-user-actions">
          <AdminExportButton mode="customers" :rows="filteredUsers.filter(user => user.role === 'user')" :disabled="loading || !!assigningRoleUserId" />
          <button type="button" class="admin-btn admin-btn--secondary" :disabled="loading" :aria-busy="loading" @click="fetchUsers">
            <i v-if="loading" class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
            {{ loading ? 'Đang tải…' : 'Làm mới' }}
          </button>
        </div>
      </AdminPanelHeader>

      <AdminToolbar class="admin-user-toolbar" unstyled>
        <input v-model="keyword" type="search" class="admin-user-toolbar__input"
          aria-label="Tìm tài khoản" placeholder="Tìm theo tên, email, số điện thoại, địa chỉ..." />
        <select v-model="selectedRole" class="admin-user-toolbar__select" aria-label="Lọc theo vai trò">
          <option value="">Tất cả vai trò</option>
          <option v-for="role in roles" :key="role._id" :value="role.code">{{ role.name }}</option>
        </select>
        <select v-model="selectedStatus" class="admin-user-toolbar__select" aria-label="Lọc theo trạng thái">
          <option value="">Tất cả trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="pending">Chờ kích hoạt</option>
          <option value="blocked">Bị khóa</option>
        </select>
      </AdminToolbar>

      <AdminEmptyState v-if="loading" class="users-empty" role="status" unstyled>Đang tải danh sách người dùng…</AdminEmptyState>
      <AdminEmptyState v-else-if="!filteredUsers.length" class="users-empty" role="status" unstyled>Không có người dùng phù hợp.</AdminEmptyState>
      <AdminTableRegion v-else class="users-table-region" unstyled>
        <AdminTable class="users-table" aria-labelledby="users-heading" unstyled>
          <colgroup><col class="users-col-identity" /><col class="users-col-contact" /><col class="users-col-role" /><col class="users-col-status" /><col class="users-col-actions" /></colgroup>
          <thead><tr>
            <th scope="col">Người dùng</th><th scope="col">Liên hệ</th><th scope="col">Vai trò</th><th scope="col">Trạng thái</th><th scope="col">Hành động</th>
          </tr></thead>
          <tbody>
            <tr v-for="item in paginatedUser" :key="item._id">
              <td class="users-identity-cell">
                <div class="users-identity">
                  <span class="users-avatar" :class="{ 'users-avatar--admin': item.role === 'admin' }" aria-hidden="true">
                    <img v-if="userAvatar(item)" :src="userAvatar(item)" alt="" @error="failedAvatars.add(normalizeId(item))" />
                    <span v-else>{{ userInitials(item) }}</span>
                  </span>
                  <div class="users-identity__copy"><strong>{{ item.name || 'Chưa có tên' }}</strong><span>{{ item.email || '—' }}</span></div>
                </div>
              </td>
              <td class="users-contact-cell" data-label="Liên hệ">
                <div class="users-contact"><span>{{ item.address || item.city || '—' }}</span><span>{{ item.phone || '—' }}</span></div>
              </td>
              <td class="users-role-cell" data-label="Vai trò">
                <select v-if="canManageRoles && roles.length && canManageAccount(item) && !isProtectedSelf(item)"
                  class="users-role-select" :aria-label="'Vai trò của ' + (item.name || item.email)" :value="roleIdForUser(item)"
                  :disabled="!!assigningRoleUserId" @change="changeUserRole(item, $event)">
                  <option v-for="role in roles" :key="role._id" :value="role._id"
                    :disabled="role.status === 'inactive' || (role.is_system && role.code === 'admin' && authStore.role !== 'admin')">{{ role.name }}</option>
                </select>
                <span v-else :class="roleBadgeClass(item.role)">{{ resolveType(item.role) }}</span>
              </td>
              <td class="users-status-cell" data-label="Trạng thái"><span :class="statusBadgeClass(item.status || 'active')">{{ statusText(item.status || 'active') }}</span></td>
              <td class="users-actions-cell">
                <small v-if="isProtectedSelf(item)" class="users-protected">Tài khoản Admin của bạn được bảo vệ.</small>
                <div v-else class="users-row-actions">
                  <button v-if="canUpdateUsers && item.status !== 'blocked' && canManageAccount(item)" type="button" class="admin-btn admin-btn--warning"
                    :disabled="!!assigningRoleUserId" :aria-label="'Chặn ' + (item.name || item.email)" @click="blockUser(item)">Chặn</button>
                  <button v-if="canUpdateUsers && item.status === 'blocked' && canManageAccount(item)" type="button" class="admin-btn admin-btn--success"
                    :disabled="!!assigningRoleUserId" :aria-label="'Khôi phục ' + (item.name || item.email)" @click="restoreUser(item)">Khôi phục</button>
                  <button v-if="canDeleteUsers && canManageAccount(item) && !isSelf(item)" type="button" class="admin-btn admin-btn--danger"
                    :disabled="!!assigningRoleUserId" :aria-label="'Xóa ' + (item.name || item.email)" @click="removeUser(item)">Xóa</button>
                  <small v-if="!canManageAccount(item) || (!canUpdateUsers && (!canDeleteUsers || isSelf(item)))" class="users-protected">Không có quyền thao tác.</small>
                </div>
              </td>
            </tr>
          </tbody>
        </AdminTable>
      </AdminTableRegion>
      <footer class="users-footer">
        <AdminPagination v-model="currentPage" :total-items="filteredUsers.length" :page-size="pageSize" />
      </footer>
    </AdminPanel>
  </div>
</template>

<style scoped>
/* Hallmark · macrostructure: account register · genre: modern-minimal · theme: existing FreshMart Admin navy/teal · reference: user screenshot
 * pre-emit critique: P4 H5 E4 S5 R5 V4 · scope: user administration · no added motion */
.users-page {
  --users-ink: var(--admin-sidebar);
  --users-muted: color-mix(in srgb, var(--admin-sidebar) 76%, var(--admin-card));
  --users-soft: color-mix(in srgb, var(--admin-bg) 60%, var(--admin-card));
  --users-role-bg: color-mix(in srgb, var(--admin-info) 14%, var(--admin-card));
  --users-success-bg: color-mix(in srgb, var(--admin-accent) 16%, var(--admin-card));
  --users-success-ink: color-mix(in srgb, var(--admin-accent) 36%, var(--admin-sidebar-dark));
  --users-blocked-bg: color-mix(in srgb, var(--admin-danger) 12%, var(--admin-card));
  --users-blocked-ink: color-mix(in srgb, var(--admin-danger) 66%, var(--admin-sidebar-dark));
  --users-danger-button: color-mix(in srgb, var(--admin-danger) 80%, var(--admin-sidebar-dark));
  min-width: 0;
  color: var(--users-ink);
}
.admin-panel--users { overflow: hidden; border-radius: 0; background: var(--admin-card); }
.users-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 20px 20px 16px; }
.users-header > div:first-child { min-width: 0; }
.users-header h1 { margin: 0; font-size: 18px; line-height: 1.4; font-weight: 700; color: var(--users-ink); overflow-wrap: anywhere; }
.users-header p { margin: 4px 0 0; font-size: 13px; line-height: 1.5; color: var(--users-muted); }
.admin-user-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.users-page .admin-btn { min-height: 36px; white-space: nowrap; }
.users-page .admin-btn--danger { background: var(--users-danger-button); color: var(--admin-card); }
.users-page .admin-btn--success { background: var(--users-success-ink); color: var(--admin-card); }
.admin-user-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) 164px 164px; gap: 10px; padding: 0 20px 20px; }
.admin-user-toolbar__input, .admin-user-toolbar__select, .users-role-select {
  width: 100%; min-width: 0; min-height: 40px; padding: 8px 12px; border: 1px solid var(--admin-border); border-radius: 0;
  background: var(--admin-card); color: var(--users-ink); font-size: 13px;
}
.admin-user-toolbar__input::placeholder { color: var(--users-muted); }
.admin-user-toolbar__input:focus, .admin-user-toolbar__select:focus, .users-role-select:focus { outline: 2px solid var(--admin-sidebar); outline-offset: 2px; }
.users-page :deep(button:focus-visible) { outline: 2px solid var(--admin-sidebar); outline-offset: 3px; }
.users-page :deep(button) { border-radius: 0; }
.users-page :deep(button:enabled:hover) { filter: brightness(.96); }
.users-page :deep(button:enabled:active) { filter: brightness(.9); }
.users-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 13px; line-height: 1.5; }
.users-col-identity { width: 30%; }.users-col-contact { width: 22%; }.users-col-role { width: 14%; }.users-col-status { width: 14%; }.users-col-actions { width: 20%; }
.users-table th { padding: 12px 16px; background: var(--users-soft); color: var(--users-muted); text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; font-weight: 600; border-block: 1px solid var(--admin-border); }
.users-table td { padding: 16px; border-bottom: 1px solid var(--admin-border); vertical-align: middle; overflow-wrap: anywhere; }
.users-table tr:last-child td { border-bottom: 0; }
.users-table tbody tr:hover { background: var(--users-soft); }
.users-identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.users-avatar { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; border-radius: 0; background: var(--admin-border); color: var(--users-ink); font-size: 14px; font-weight: 700; }
.users-avatar--admin { background: var(--admin-sidebar); color: var(--admin-card); }
.users-avatar img { width: 100%; height: 100%; object-fit: cover; }
.users-identity__copy { display: grid; min-width: 0; gap: 2px; }
.users-identity__copy strong { font-size: 14px; font-weight: 600; color: var(--users-ink); }
.users-identity__copy > span, .users-contact { color: var(--users-muted); font-size: 12px; }
.users-contact { display: grid; gap: 2px; }
.users-role-select { max-width: 150px; min-height: 36px; padding: 6px 8px; }
.users-role-select:disabled { opacity: .55; cursor: wait; }
.admin-user-role, .admin-user-status { display: inline-flex; align-items: center; min-height: 24px; padding: 3px 10px; border-radius: 0; font-size: 11px; line-height: 1.5; font-weight: 600; white-space: nowrap; }
.admin-user-role { background: var(--users-role-bg); color: var(--users-ink); }
.admin-user-status--active { background: var(--users-success-bg); color: var(--users-success-ink); }
.admin-user-status--blocked { background: var(--users-blocked-bg); color: var(--users-blocked-ink); }
.admin-user-status--pending { background: #fff3d6; color: #755000; }
.users-row-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.users-protected { display: block; max-width: 180px; color: var(--users-muted); font-size: 12px; line-height: 1.5; }
.users-footer { border-top: 1px solid var(--admin-border); padding: 12px 20px; }
.users-footer :deep(.admin-pagination) { margin: 0; gap: 12px; }
.users-empty { padding: 40px 20px; color: var(--users-muted); text-align: center; font-size: 14px; }
@media (max-width: 1100px) {
  .admin-user-toolbar { grid-template-columns: minmax(0, 1fr) 144px 144px; }
  .users-table th, .users-table td { padding: 12px; }
  .users-col-identity { width: 29%; }.users-col-contact { width: 21%; }.users-col-role { width: 16%; }.users-col-status { width: 14%; }.users-col-actions { width: 20%; }
}
@media (max-width: 900px) {
  .admin-user-toolbar { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .admin-user-toolbar__input { grid-column: 1 / -1; }
}
@media (max-width: 1100px) {
  .users-header { align-items: flex-start; padding: 16px; }
  .admin-user-toolbar { padding: 0 16px 16px; }
  .users-table, .users-table tbody { display: block; }
  .users-table colgroup { display: none; }
  .users-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .users-table tbody tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; padding: 16px; border-top: 1px solid var(--admin-border); }
  .users-table td { padding: 0; border: 0; min-width: 0; }
  .users-identity-cell, .users-contact-cell, .users-actions-cell { grid-column: 1 / -1; }
  .users-table td[data-label]::before { display: block; content: attr(data-label); margin-bottom: 4px; color: var(--users-muted); font-size: 11px; }
  .users-role-select { max-width: 160px; }
  .users-contact { gap: 4px; }
  .users-protected { max-width: none; }
  .users-footer { padding: 12px 16px; }
}
@media (max-width: 480px) {
  .admin-user-toolbar { grid-template-columns: minmax(0, 1fr); }
}
</style>
