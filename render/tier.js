// Offline rendering always uses the full desktop pipeline, whatever the frame size.
export const isPhone = () => false;
export const readTier = () => ({ phone: false, tier: 'high', start: 0, known: true });
export const remember = () => {};
