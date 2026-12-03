const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000;

function activationEvents(userId) {
  return { type: 'mail.activation', idempotencyKey: new RegExp(`^activation:${userId}(?::[a-f\\d]{64})?$`, 'i') };
}

function authenticationUserId(event) {
  const key = String(event.idempotencyKey || '');
  if (event.type === 'mail.activation') return key.match(/^activation:([a-f\d]{24})(?::[a-f\d]{64})?$/i)?.[1]?.toLowerCase();
  if (event.type === 'mail.reset-password') return key.match(/^password-reset:([a-f\d]{24}):.+$/i)?.[1]?.toLowerCase();
  return undefined;
}

module.exports = { ACTIVATION_TTL_MS, activationEvents, authenticationUserId };
