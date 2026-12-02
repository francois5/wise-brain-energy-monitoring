// Les options des deux graphes ECharts, construites à partir de la série. Fonctions PURES :
// aucun calcul de valeur (tout vient de l'API), seulement la mise en forme pour ECharts.
// Testées dans test/unit/chartOptions.test.ts.
import type { EChartsOption, TooltipComponentFormatterCallbackParams } from 'echarts';
import type { SeriesPoint } from '../api';
import { formatCoverageShort, formatEur, formatEurPerMwh, formatKwh, formatNumber } from '../format';
import { COLORS } from '../theme';

// Infobulle commune : le seau, ses valeurs, et de quoi elles sont faites (complétude).
function tooltip(points: SeriesPoint[], labels: string[], lines: (point: SeriesPoint) => [string, string, string][]) {
  return {
    trigger: 'axis' as const, // TS : `as const` garde la valeur exacte 'axis' (ECharts n'accepte que certains mots)
    formatter: (params: TooltipComponentFormatterCallbackParams) => {
      const first = Array.isArray(params) ? params[0] : params;
      const index = first?.dataIndex ?? 0;
      const point = points[index];
      if (!point) return '';
      const rows = lines(point).map(([color, name, value]) => `<span style="color:${color}">●</span> ${name} : <b>${value}</b>`);
      return [`<b>${labels[index] ?? ''}</b>`, ...rows, `<small>quarts d'heure mesurés : ${formatCoverageShort(point.coverage)}</small>`].join('<br/>');
    },
  };
}

// Les seaux sans aucune donnée (valeur null) : une zone grisée « pas de données », pour qu'un
// trou se voie au lieu de passer pour un zéro ou de disparaître de l'axe.
function noDataAreas(points: SeriesPoint[], labels: string[]) {
  const areas = points.flatMap((point, index) =>
    point.withdrawnKwh === null ? [[{ xAxis: labels[index] ?? '' }, { xAxis: labels[index] ?? '' }]] : [],
  );
  return {
    silent: true,
    itemStyle: { color: COLORS.noData },
    label: { show: true, position: 'insideTop' as const, color: COLORS.sage, fontSize: 11, formatter: 'pas de\ndonnées' },
    // TS : `as [{ xAxis: string }, { xAxis: string }][]` précise que chaque zone est un couple (début, fin)
    data: areas as [{ xAxis: string }, { xAxis: string }][],
  };
}

const axisValue = (value: number) => formatNumber(value).replace(/,00$/, ''); // « 1 200 » plutôt que « 1 200,00 »

// Onglet Énergie : soutiré vers le haut (vert profond), injecté vers le bas (or), en miroir.
export function buildEnergyChartOption(points: SeriesPoint[], labels: string[]): EChartsOption {
  return {
    color: [COLORS.deepGreen, COLORS.gold],
    textStyle: { fontFamily: 'Raleway, sans-serif', color: COLORS.text },
    grid: { left: 70, right: 24, top: 48, bottom: 72 },
    legend: { top: 0, data: ['Soutiré', 'Injecté'] },
    tooltip: tooltip(points, labels, (point) => [
      [COLORS.deepGreen, 'Soutiré', formatKwh(point.withdrawnKwh)],
      [COLORS.gold, 'Injecté', formatKwh(point.injectedKwh)],
    ]),
    xAxis: { type: 'category', data: labels, axisLabel: { rotate: labels.length > 10 ? 45 : 0 } },
    yAxis: { type: 'value', name: 'kWh', axisLabel: { formatter: axisValue }, splitLine: { lineStyle: { color: COLORS.grid } } },
    series: [
      {
        name: 'Soutiré',
        type: 'bar',
        stack: 'energie', // même pile : soutiré au-dessus de l'axe, injecté en dessous
        data: points.map((point) => point.withdrawnKwh),
        markArea: noDataAreas(points, labels),
      },
      {
        name: 'Injecté',
        type: 'bar',
        stack: 'energie',
        // Affiché en négatif pour le miroir ; l'infobulle et le tableau montrent la vraie valeur.
        data: points.map((point) => (point.injectedKwh === null ? null : -point.injectedKwh)),
      },
    ],
  };
}

// Onglet Finance : coût et valeur de l'injection en € (axe de gauche, négatifs visibles), et le
// prix moyen du marché en €/MWh (axe de droite, ligne).
export function buildFinanceChartOption(points: SeriesPoint[], labels: string[]): EChartsOption {
  return {
    color: [COLORS.deepGreen, COLORS.gold, COLORS.sage],
    textStyle: { fontFamily: 'Raleway, sans-serif', color: COLORS.text },
    grid: { left: 70, right: 80, top: 48, bottom: 72 },
    legend: { top: 0, data: ['Coût du soutirage', "Valeur de l'injection", 'Prix moyen du marché'] },
    tooltip: tooltip(points, labels, (point) => [
      [COLORS.deepGreen, 'Coût du soutirage', formatEur(point.withdrawalCostEur)],
      [COLORS.gold, "Valeur de l'injection", formatEur(point.injectionValueEur)],
      [COLORS.sage, 'Prix moyen du marché', formatEurPerMwh(point.avgMarketPriceEurPerMwh)],
    ]),
    xAxis: { type: 'category', data: labels, axisLabel: { rotate: labels.length > 10 ? 45 : 0 } },
    yAxis: [
      { type: 'value', name: '€', axisLabel: { formatter: axisValue }, splitLine: { lineStyle: { color: COLORS.grid } } },
      { type: 'value', name: '€/MWh', axisLabel: { formatter: axisValue }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Coût du soutirage', type: 'bar', data: points.map((point) => point.withdrawalCostEur), markArea: noDataAreas(points, labels) },
      { name: "Valeur de l'injection", type: 'bar', data: points.map((point) => point.injectionValueEur) },
      {
        name: 'Prix moyen du marché',
        type: 'line',
        yAxisIndex: 1, // axe de droite
        data: points.map((point) => point.avgMarketPriceEurPerMwh),
        lineStyle: { type: 'dashed', width: 2 },
        showSymbol: points.length <= 50,
      },
    ],
  };
}
