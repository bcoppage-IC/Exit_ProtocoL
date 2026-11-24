/* Ready Check (Part 13): an untimed one-click step waits until every active player
   (not Stuck, not idle) has clicked Ready. Bots answer at once through Bots.hooks.onReadyCheck.
   Idle players drop out of the total, so a step never waits on someone who is away.
   The screen reads counts only through Game.readyView(p): no names, no ids, no bot flags. */
class ReadyCheck {
  constructor() { this.key = null; this.ids = new Set(); }
  /* Open the check for this step key. Same key: keep the ready set. New key (or none): reset. */
  openFor(key) {
    if (this.key === key) return false;
    this.key = key;
    this.ids = new Set();
    return true;
  }
  clear() { this.key = null; this.ids = new Set(); }
  has(id) { return this.ids.has(id); }
  add(id) { this.ids.add(id); }
  toJSON() { return this.key === null ? null : { key: this.key, ids: [...this.ids] }; }
  /* Older saves have no ready field: they load with an empty set. */
  static fromJSON(data) {
    const r = new ReadyCheck();
    if (data && data.key != null) { r.key = data.key; r.ids = new Set(data.ids); }
    return r;
  }
}
export { ReadyCheck };
