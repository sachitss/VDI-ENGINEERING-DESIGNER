import type { Trade } from '../core/extra';

/** Drawing layer of each trade beside the heating plant. */
export type TradeLayer = 'OPENING' | 'STAIR' | 'SOLAR_CIRCUIT' | 'POWER' | 'AUTOMATION' | 'SECURITY' | 'DATA' | 'GARAGE' | 'CONNECTION';
export const TRADE_LAYER: Record<Trade, TradeLayer> = { opening: 'OPENING', stair: 'STAIR', solar: 'SOLAR_CIRCUIT', power: 'POWER', auto: 'AUTOMATION', safe: 'SECURITY', data: 'DATA', garage: 'GARAGE', link: 'CONNECTION' };
/** AutoCAD colour of each layer. */
export const TRADE_ACI: Record<TradeLayer, number> = { OPENING: 42, STAIR: 33, SOLAR_CIRCUIT: 20, POWER: 40, AUTOMATION: 200, SECURITY: 10, DATA: 94, GARAGE: 36, CONNECTION: 1 };
