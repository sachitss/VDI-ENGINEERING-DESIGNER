import type { ChainItem, CircuitInput, ConsumerType, Design, Kind, Project } from './model';

let counter = 0;
export const uid = (prefix: string): string => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

const items = (...kinds: Kind[]): ChainItem[] => kinds.map((kind, i) => ({ id: `${kind}${i}`, kind }));

export const DEFAULT_TEMPS: Record<ConsumerType, [number, number]> = {
  radiator: [50, 40], floor: [35, 28], ahu: [55, 40], fancoil: [45, 40], dhw: [55, 45],
};

/** Standard assembly for a heating circuit: mixed for radiators and floor heating, unmixed otherwise. */
export function circuitTemplate(type: ConsumerType, name: string, loads: number[], mixed = type === 'radiator' || type === 'floor'): CircuitInput {
  const [supplyT, returnT] = DEFAULT_TEMPS[type];
  return {
    id: uid('c'), name, type, supplyT, returnT, returnType: 'direct',
    supply: mixed ? items('shutoff', 'mix3', 'pump', 'check', 'sensor', 'shutoff') : items('shutoff', 'pump', 'check', 'sensor', 'shutoff'),
    ret: mixed ? items('shutoff', 'sensor', 'strainer', 'bypassTee', 'shutoff') : items('shutoff', 'sensor', 'strainer', 'shutoff'),
    consumers: loads.map((loadKw, i) => ({
      id: `u${i}`, name: `${name} ${i + 1}`, loadKw, dpKpa: null, mainLength: i === 0 ? 12 : 8, branchLength: 4, balancing: loads.length > 1,
    })),
  };
}

export function heatingDistributor(lang: 'de' | 'en'): Design {
  const t = (de: string, en: string) => (lang === 'de' ? de : en);
  const circuits = [
    circuitTemplate('radiator', t('Heizkörper', 'Radiators'), [18, 15, 12]),
    circuitTemplate('floor', t('Fußbodenheizung', 'Floor heating'), [10, 10]),
    circuitTemplate('ahu', t('Lüftung', 'Air handling'), [30]),
    circuitTemplate('dhw', t('Trinkwarmwasser', 'Hot water'), [25]),
  ];
  return {
    plant: {
      generatorName: t('Wärmepumpe', 'Heat pump'), generatorType: 'heatpump', generatorKw: 120, generatorSupplyT: 55, generatorSpread: 8,
      generatorDpKpa: null, decoupling: 'separator', bufferLitres: 1000,
      supply: items('shutoff', 'safety', 'sensor'),
      ret: items('strainer', 'pump', 'check', 'expansion', 'shutoff'),
    },
    circuits,
    rules: {
      material: 'steel', maxGradient: 100, maxVelocity: 1.0, headerMaxVelocity: 0.6, separatorMaxVelocity: 0.1,
      minAuthority: 0.3, insulationMm: 40, clearanceMm: 50,
    },
    room: { length: 7.5, width: 4, height: 3.2, beams: [] },
    overrides: {},
  };
}

export function newProject(name: string, lang: 'de' | 'en'): Project {
  return { schema: 1, id: uid('p'), name, author: '', design: heatingDistributor(lang), revisions: [] };
}
