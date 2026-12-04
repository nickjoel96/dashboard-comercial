class EventBus {
  constructor() {
    this.listeners = {};
  }
  on(eventName, callback) {
    if (!this.listeners[eventName]) this.listeners[eventName] = [];
    this.listeners[eventName].push(callback);
  }
  emit(eventName, payload) {
    (this.listeners[eventName] || []).forEach(cb => {
      try { cb(payload); } catch (err) { console.error(`[EventBus:${eventName}]`, err); }
    });
  }
}
export const bus = new EventBus();
