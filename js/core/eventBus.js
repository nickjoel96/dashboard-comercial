/**
 * EventBus: Bus de mensajería desacoplado (Pub/Sub) para que cada módulo
 * del dashboard escuche y emita eventos sin depender directamente de los demás.
 */
class EventBus {
  constructor() {
    this.listeners = {};
  }

  on(eventName, callback) {
    if (!this.listeners[eventName]) {
      this.listeners[eventName] = [];
    }
    this.listeners[eventName].push(callback);
  }

  emit(eventName, payload) {
    const subs = this.listeners[eventName] || [];
    subs.forEach(cb => {
      try {
        cb(payload);
      } catch (err) {
        console.error(`[EventBus] Error en evento "${eventName}":`, err);
      }
    });
  }
}

export const bus = new EventBus();
