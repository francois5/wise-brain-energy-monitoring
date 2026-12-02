// Tests unitaires des options des graphes (charts/chartOptions.ts).
import { describe, expect, it } from 'vitest';
import type { SeriesPoint } from '../../src/api';
import { buildEnergyChartOption, buildFinanceChartOption } from '../../src/charts/chartOptions';

const coverage = { expected: 4, measured: 4, estimated: 0, error: 0, missing: 0, priced: 4 };
const point = (values: Partial<SeriesPoint>): SeriesPoint => ({ // TS : Partial<T> = T avec tous les champs facultatifs
  start: '', end: '', withdrawnKwh: 0, injectedKwh: 0, withdrawalCostEur: 0, injectionValueEur: 0, avgMarketPriceEurPerMwh: 50, coverage, ...values,
});

const points = [
  point({ withdrawnKwh: 3.23, injectedKwh: 11.05, injectionValueEur: 0.37 }), // soutirage et injection dans la même heure
  point({ withdrawnKwh: null, injectedKwh: null, withdrawalCostEur: null, injectionValueEur: null, coverage: { ...coverage, measured: 0, missing: 4 } }),
  point({ withdrawnKwh: 0, injectedKwh: 62.01, injectionValueEur: -2.48, avgMarketPriceEurPerMwh: -33.96 }),
];
const labels = ['sam. 24/10 15:00', 'dim. 25/10 10:00', 'sam. 24/10 13:00'];

// TS : `as any` = « ne vérifie pas » ; on lit dans l'objet d'options sans retaper tout son type
const series = (option: object) => (option as any).series;

describe('graphe Énergie', () => {
  it('soutiré vers le haut, injecté vers le bas (en négatif), un trou reste un trou (null)', () => {
    const [withdrawn, injected] = series(buildEnergyChartOption(points, labels));
    expect(withdrawn.data).toEqual([3.23, null, 0]);
    expect(injected.data).toEqual([-11.05, null, -62.01]);
  });

  it('le seau sans données est grisé « pas de données »', () => {
    const [withdrawn] = series(buildEnergyChartOption(points, labels));
    expect(withdrawn.markArea.data).toEqual([[{ xAxis: 'dim. 25/10 10:00' }, { xAxis: 'dim. 25/10 10:00' }]]);
  });

  it('l’infobulle montre la vraie valeur injectée (positive) et la complétude', () => {
    const option = buildEnergyChartOption(points, labels) as any;
    const html = option.tooltip.formatter([{ dataIndex: 0 }]).replace(/[  ]/g, ' ');
    expect(html).toContain('Injecté : <b>11,05 kWh</b>');
    expect(html).toContain('quarts d\'heure mesurés : 4/4');
  });
});

describe('graphe Finance', () => {
  it('les valeurs négatives restent négatives ; le prix du marché est sur l’axe de droite', () => {
    const [cost, value, price] = series(buildFinanceChartOption(points, labels));
    expect(value.data).toEqual([0.37, null, -2.48]);
    expect(cost.data[1]).toBeNull();
    expect(price.yAxisIndex).toBe(1);
    expect(price.data).toEqual([50, 50, -33.96]);
  });
});
