// Synthetic eval fixture (repository data, not a user's track).
setcps(118 / 60 / 4);

stack(
  // drums
  s('bd*4'),
  s('~ sd ~ sd'),
  s('hh*8').gain(0.5),
  // bass
  note('<[d2 ~ d2 f2] [~ d2 a1 ~] [bb1 ~ bb1 c2] [~ a1 a1 ~]>').s('sawtooth').lpf(600).release(0.1),
  // pad
  chord('<Dm Dm Bb A>').voicing().s('gm_pad_warm').gain(0.4),
);
