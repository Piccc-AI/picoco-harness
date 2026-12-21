import { EventEmitter } from 'node:events'

export type PicccSseEvent =
  | { type: 'auth'; payload: unknown }
  | { type: 'config'; payload: unknown }
  | { type: 'task'; payload: unknown }
  | { type: 'media'; payload: unknown }
  | { type: 'ping'; payload: { ts: number } }

export class PicccEventsBus {
  private readonly emitter = new EventEmitter()

  constructor() {
    this.emitter.setMaxListeners(100)
  }

  emit(event: PicccSseEvent): void {
    this.emitter.emit('event', event)
  }

  subscribe(listener: (event: PicccSseEvent) => void): () => void {
    this.emitter.on('event', listener)
    return () => {
      this.emitter.off('event', listener)
    }
  }
}
