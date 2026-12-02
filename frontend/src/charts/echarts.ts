// ECharts « à la carte » : on n'embarque que les morceaux utilisés (le paquet complet est lourd).
// Rendu SVG : net à toutes les tailles, et sans dépendre d'un <canvas>.
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, MarkAreaComponent, TooltipComponent } from 'echarts/components';
import { use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

use([BarChart, LineChart, GridComponent, LegendComponent, MarkAreaComponent, TooltipComponent, SVGRenderer]);

export { default as VChart } from 'vue-echarts';
