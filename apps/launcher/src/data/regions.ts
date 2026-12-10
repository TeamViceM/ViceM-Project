// Baked-in region manifest — the SDR PoP pattern (Steam ships 172 relay
// points in its client; we ship our region table the same way). Rendered
// offline, zero network lookups. Codes are what servers publish; the table
// turns them into human text for detail surfaces.

export interface RegionInfo {
  code: string;
  location: string;
  operator: string;
}

export const REGIONS: Record<string, RegionInfo> = {
  us_east: { code: 'us_east', location: 'Ashburn, VA', operator: 'ViceM Relay' },
  us_central: { code: 'us_central', location: 'Dallas, TX', operator: 'ViceM Relay' },
  us_west: { code: 'us_west', location: 'San Jose, CA', operator: 'Pacific Bridge' },
  eu_lon: { code: 'eu_lon', location: 'London, UK', operator: 'Atlantic Link' },
  eu_par: { code: 'eu_par', location: 'Paris, FR', operator: 'Atlantic Link' },
  eu_fra: { code: 'eu_fra', location: 'Frankfurt, DE', operator: 'Rhein Net' },
  eu_mad: { code: 'eu_mad', location: 'Madrid, ES', operator: 'Iberia Connect' },
  sa_gru: { code: 'sa_gru', location: 'São Paulo, BR', operator: 'Tropic Cable' },
  sa_scl: { code: 'sa_scl', location: 'Santiago, CL', operator: 'Tropic Cable' },
};

export function regionInfo(code: string): RegionInfo | undefined {
  return REGIONS[code];
}
