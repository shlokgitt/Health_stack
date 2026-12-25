export function createCircuitBreaker({
  failureThreshold = 3,
  cooldownMs = 30_000,
  now = () => Date.now(),
} = {}) {
  let state = "closed"; // closed | open | half_open
  let failures = 0;
  let openedAt = 0;

  return {
    getState() {
      if (state === "open" && now() - openedAt >= cooldownMs) {
        return "half_open";
      }
      return state;
    },
    async execute(action) {
      const current = this.getState();
      if (current === "open") {
        const err = new Error("Circuit breaker is open");
        err.code = "CIRCUIT_OPEN";
        throw err;
      }

      try {
        const result = await action();
        failures = 0;
        state = "closed";
        return result;
      } catch (error) {
        failures += 1;
        if (failures >= failureThreshold || current === "half_open") {
          state = "open";
          openedAt = now();
        }
        throw error;
      }
    },
    reset() {
      state = "closed";
      failures = 0;
      openedAt = 0;
    },
  };
}
