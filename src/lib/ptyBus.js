const dataHandlers = new Set();
const exitHandlers = new Set();
const cwdHandlers = new Set();
const captureHandlers = new Set();
const captureUpdateHandlers = new Set();

export const ptyBus = {
  onData(handler) {
    dataHandlers.add(handler);
    return () => dataHandlers.delete(handler);
  },
  onExit(handler) {
    exitHandlers.add(handler);
    return () => exitHandlers.delete(handler);
  },
  onCwd(handler) {
    cwdHandlers.add(handler);
    return () => cwdHandlers.delete(handler);
  },
  onCapture(handler) {
    captureHandlers.add(handler);
    return () => captureHandlers.delete(handler);
  },
  onCaptureUpdate(handler) {
    captureUpdateHandlers.add(handler);
    return () => captureUpdateHandlers.delete(handler);
  },
  emitData(payload) {
    dataHandlers.forEach((handler) => handler(payload));
  },
  emitExit(payload) {
    exitHandlers.forEach((handler) => handler(payload));
  },
  emitCwd(payload) {
    cwdHandlers.forEach((handler) => handler(payload));
  },
  emitCapture(payload) {
    captureHandlers.forEach((handler) => handler(payload));
  },
  emitCaptureUpdate(payload) {
    captureUpdateHandlers.forEach((handler) => handler(payload));
  },
  wire() {
    if (!window.commandnotes) return () => {};
    const offs = [
      window.commandnotes.events.onPtyData((payload) => ptyBus.emitData(payload)),
      window.commandnotes.events.onPtyExit((payload) => ptyBus.emitExit(payload)),
      window.commandnotes.events.onPtyCwd((payload) => ptyBus.emitCwd(payload)),
      window.commandnotes.events.onCommandCaptured((payload) => ptyBus.emitCapture(payload)),
      window.commandnotes.events.onCommandUpdated((payload) => ptyBus.emitCaptureUpdate(payload)),
    ];
    return () => offs.forEach((off) => off());
  },
};
