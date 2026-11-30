// Voice detection from microphone levels.
// Background noise floor = the quietest 250 ms bucket seen so far. It falls at once to any
// quieter bucket but rises only slowly (×2 per FLOOR_DOUBLING_MS), so a teacher talking
// without a real gap can't push the floor up to voice level, while a room that really got
// louder (fan, chatter) is followed within ~20–40 s.
(() => {
  const LT = globalThis.LT ??= {};
  const FLOOR_DOUBLING_MS = 20000;

  LT.createVoiceDetector = now => {
    let floor = null, bucketStart = now, bucketMin = 1;
    // → true if this level counts as voice
    return (level, now) => {
      bucketMin = Math.min(bucketMin, level);
      if (now - bucketStart > 250) {
        const rose = floor * 2 ** ((now - bucketStart) / FLOOR_DOUBLING_MS);
        floor = floor === null || bucketMin < floor ? bucketMin : Math.min(bucketMin, rose);
        bucketMin = 1; bucketStart = now;
      }
      return level > (floor ?? level) * 2.5 + 0.02;
    };
  };
})();
