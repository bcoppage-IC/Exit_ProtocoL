// build 260f82f + d2ee908 (Dec 7: items 1, 5, 3, shelter msg)
import { Actor } from "base44:runtime/actors";
import "./rules.bundle.js";
import { GameServer } from "./server.js";

export default class GameActor extends Actor<any, any> {
  tickIntervalMs = 100;
  private _server: GameServer | null = null;

  private srv(): GameServer {
    if (!this._server) {
      this._server = new GameServer({
        storage: this.storage,
        broadcast: (msg: any) => this.broadcast(msg),
        getConnections: () => this.getConnections(),
        schedule: (key: string, at: number) => this.schedule(key, at),
        cancelSchedule: (key: string) => this.cancelSchedule(key),
        now: () => Date.now(),
        ep: (globalThis as any).EP,
        log: (...args: any[]) => console.log(...args),
      });
    }
    return this._server;
  }

  shouldTick(): boolean {
    return this.srv().shouldTick();
  }

  async handleStart(): Promise<void> {
    await this.srv().handleStart();
  }

  async handleConnect(conn: any): Promise<void> {
    await this.srv().handleConnect(conn);
  }

  async handleMessage(conn: any, msg: any): Promise<void> {
    await this.srv().handleMessage(conn, msg);
  }

  async handleClose(conn: any): Promise<void> {
    await this.srv().handleClose(conn);
  }

  async handleTick(): Promise<void> {
    await this.srv().handleTick();
  }

  async handleWake(key: string): Promise<void> {
    await this.srv().handleWake(key);
  }
}
