/**
 * Lightweight logger wrapper for consistent timestamps and levels
 */
function ts() { return new Date().toISOString(); }

function formatArgs(level, args) {
  return [`[${level}]`, ts(), ...args];
}

module.exports = {
  info: (...args) => console.log(...formatArgs('INFO', args)),
  warn: (...args) => console.warn(...formatArgs('WARN', args)),
  error: (...args) => console.error(...formatArgs('ERROR', args)),
  debug: (...args) => {
    if (process.env.DEBUG) console.debug(...formatArgs('DEBUG', args));
  }
};
