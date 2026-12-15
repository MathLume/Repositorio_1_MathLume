'use strict';
function shouldLockAccount(consecutiveFailures, windowMinutes) {
  return Number.isInteger(consecutiveFailures) && consecutiveFailures >= 5 &&
    Number.isFinite(windowMinutes) && windowMinutes >= 0 && windowMinutes <= 10;
}
function isResetTokenValid(expiresAt, usedAt, now = Date.now()) {
  const expiry = new Date(expiresAt).getTime();
  return Number.isFinite(expiry) && expiry > now && (usedAt === null || usedAt === undefined);
}
function nextVersionNumber(currentMax) {
  if (!Number.isInteger(currentMax) || currentMax < 0) throw new TypeError('Versão atual inválida.');
  return currentMax + 1;
}
module.exports={shouldLockAccount,isResetTokenValid,nextVersionNumber};
