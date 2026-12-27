/** Browser-memory only. A failed read or reconnect never marks a message as displayed. */
export class DiscussionAttention {
  private seen = new Set<string>();
  private baseline = false;
  private version = 0;
  hasNew = false;

  observe(
    version: number,
    messages: readonly {
      message_id: string;
      is_self?: boolean;
      author_role: string;
    }[],
  ) {
    if (version < this.version) return;
    for (const message of messages) {
      if (
        this.baseline &&
        !this.seen.has(message.message_id) &&
        !message.is_self &&
        message.author_role === "student"
      )
        this.hasNew = true;
      this.seen.add(message.message_id);
    }
    this.version = version;
    this.baseline = true;
  }

  displayed(version: number) {
    if (this.baseline && version === this.version) this.hasNew = false;
  }

  reset() {
    this.seen.clear();
    this.baseline = false;
    this.version = 0;
    this.hasNew = false;
  }
}
