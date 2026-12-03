let ioInstance = null;

function initSocket(io) {
  ioInstance = io;
}

function getIO() {
  if (!ioInstance) {
    throw new Error("Socket.io chưa được khởi tạo");
  }
  return ioInstance;
}

function emitAdminNotification(payload) {
  if (!ioInstance) return;
  ioInstance.to("admin-room").emit("admin:notification", payload);
}

function disconnectUserSessions(userId) {
  if (!ioInstance?.of) return;
  for (const name of ['/', '/chat']) for (const socket of [...ioInstance.of(name).sockets.values()]) {
    if (String(socket.data.user?.id || socket.data.chatActor?.id) === String(userId)) socket.disconnect(true);
  }
}

module.exports = {
  initSocket,
  getIO,
  emitAdminNotification,
  disconnectUserSessions,
};
