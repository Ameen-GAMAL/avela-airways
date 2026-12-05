// Airport locations, not city-centre observations. Deliberately allowlisted.
export const airportCoordinates: Record<string, [number, number]> = {
  LIS: [38.77, -9.13], LHR: [51.47, -0.45], CDG: [49, 2.55],
  BCN: [41.3, 2.08], CPH: [55.6, 12.65], KEF: [63.98, -22.6],
  RAK: [31.6, -8], JFK: [40.64, -73.78], YUL: [45.47, -73.74],
  CPT: [-33.97, 18.6], KIX: [34.43, 135.23],
};
export const knownAirport = (code: string) => Object.hasOwn(airportCoordinates, code);
