// Dummy Strategist output for the picked problem.

export const strategy = {
  projectName: 'Floodline',
  angle: 'Street-level flood alerts, minutes after the water rises.',
  angleDetail:
    'Fuse the hourly county gauge feed with SMS readings from residents, score risk per block, and text only the blocks at risk. Judges see a reading texted in, the map turn, and an alert land on their own phone.',
  mapping: [
    { criterion: 'Impact', weight: 30, feature: 'SMS alert reaches at-risk blocks within 5 minutes', coverage: 8.5 },
    { criterion: 'Technical execution', weight: 25, feature: 'Gauge feed + crowd readings fused into a per-block risk score', coverage: 7.0 },
    { criterion: 'Originality', weight: 20, feature: 'Block-level targeting instead of city-wide blasts', coverage: 7.8 },
    { criterion: 'Presentation', weight: 15, feature: "Live loop: report → map → alert on a judge's phone", coverage: 6.0 },
    { criterion: 'Sponsor API use', weight: 10, feature: 'Mapline tiles + geocoding, Relay SMS two-way', coverage: 9.0 },
  ],
  sponsorTargets: [
    { prize: 'Best use of Relay SMS', amount: 2_000, fit: 'strong', requirement: 'Two-way SMS in the core loop', met: true },
    { prize: 'Best use of Mapline', amount: 2_500, fit: 'strong', requirement: 'Vector tiles and geocoding', met: true },
    { prize: 'Community choice', amount: 1_000, fit: 'possible', requirement: 'Public vote; needs a clear 20s hook', met: false },
  ],
  originality: {
    verdict: 'distinct' as const,
    summary: 'Block-level targeting with two-way SMS is not in any of the 3 closest projects.',
    risk: 'Judges may know FloodNet. Name it in the pitch and say what is different.',
    similar: [
      { name: 'FloodNet', where: 'open source, 2023', diff: 'City-wide sensor network; no resident alerts.' },
      { name: 'RiverWatch', where: 'hackathon winner, 2024', diff: 'Dashboard only; nobody is notified.' },
      { name: 'AlertMe County', where: 'commercial', diff: 'County-level alerts; hourly feed only.' },
    ],
  },
  cutList: [
    { item: 'Admin dashboard', saves: 5, why: 'Judges never see it.' },
    { item: 'Multi-language SMS', saves: 4, why: 'Keep as one roadmap line.' },
    { item: 'Resident accounts', saves: 3, why: 'Phone number is the identity.' },
    { item: 'Historical charts', saves: 2, why: 'No criterion rewards it.' },
  ],
}
