setcps(95.5/60/4)

stack(
  // drums
  s("<[bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~]!2>"),
  s("<[~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~ cp ~ ~ ~]!2>"),
  // bass
  note("<[a1@8 e2@8]!2>").s("sawtooth"),
  // vocals
  note("<[~ ~ a4@2 ~ ~ c5@6 ~ ~ ~ ~]!2>").s("triangle"),
  // other
  note("<[[a3,c#4,e4]@16]!2>").s("triangle"),
)
