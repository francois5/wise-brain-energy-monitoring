// L'état global de la page « Suivi de consommation » (Pinia, le gestionnaire d'état officiel de
// Vue 3, successeur de Vuex). C'est la SEULE source de vérité :
//   - le catalogue (organisations, sites) ;
//   - les filtres, synchronisés avec l'URL ;
//   - la série affichée, chargée à chaque changement de filtre, avec annulation de la requête
//     précédente.
// Les composants ne modifient jamais l'état directement : ils appellent les actions ci-dessous.
import { defineStore } from 'pinia';
import { computed, reactive, ref, watch } from 'vue';
import { fetchOrganisations, fetchSeries, fetchSites, type Organisation, type SeriesResponse, type Site } from '../api';
import { readFiltersFromUrl, writeFiltersToUrl, type Filters } from '../urlState';

const errorMessage = (caught: unknown) => (caught instanceof Error ? caught.message : String(caught)); // TS : `unknown` = type encore inconnu, à vérifier avant usage

export const useConsumptionStore = defineStore('consumption', () => {
  // ─── État ───────────────────────────────────────────────────────────────────
  const organisations = ref<Organisation[]>([]); // TS : une ref qui contient une liste d'organisations
  const sites = ref<Site[]>([]);
  const catalogError = ref('');
  const filters = reactive(readFiltersFromUrl()); // lus dans l'URL au chargement
  const series = ref<SeriesResponse | null>(null);
  const seriesLoading = ref(false);
  const seriesError = ref('');

  // ─── Valeurs dérivées ───────────────────────────────────────────────────────
  const currentSite = computed(() => sites.value.find((site) => site.id === filters.site) ?? null);

  // La demande de série n'existe que si le site appartient bien à l'organisation choisie (il est
  // dans SA liste de sites) et que les dates sont remplies. Sinon : null, et aucun appel.
  const seriesRequest = computed(() =>
    currentSite.value && filters.from && filters.to
      ? { org: filters.org, site: filters.site, from: filters.from, to: filters.to, granularity: filters.granularity }
      : null,
  );

  // ─── Actions (les seules façons de modifier l'état) ─────────────────────────
  async function loadOrganisations() {
    try {
      organisations.value = await fetchOrganisations();
    } catch (caught) {
      catalogError.value = errorMessage(caught);
      return;
    }
    // L'organisation lue dans l'URL est gardée si elle existe ; sinon, la première.
    if (organisations.value.some((org) => org.id === filters.org)) await loadSites(filters.org);
    else await selectOrganisation(organisations.value[0]?.id ?? '');
  }

  // Nouvelle organisation : on vide le site tout de suite (aucun appel avec le site d'une autre
  // organisation), puis on charge ses sites.
  async function selectOrganisation(orgId: string) {
    filters.org = orgId;
    filters.site = '';
    sites.value = [];
    if (orgId) await loadSites(orgId);
  }

  function selectSite(siteId: string) {
    filters.site = siteId;
    applyDefaultPeriod();
  }

  function setPeriod(from: string, to: string) {
    filters.from = from;
    filters.to = to;
  }

  function setGranularity(granularity: Filters['granularity']) { // TS : Filters['granularity'] = le type du champ granularity de Filters ('heure' | 'jour')
    filters.granularity = granularity;
  }

  function setTab(tab: Filters['tab']) {
    filters.tab = tab; // aucun appel : la série ne dépend pas de l'onglet
  }

  // ─── Fonctions internes ─────────────────────────────────────────────────────
  // Charge les sites d'une organisation ; garde le site choisi s'il en fait partie, sinon le premier.
  async function loadSites(orgId: string) {
    try {
      const list = await fetchSites(orgId);
      if (filters.org !== orgId) return; // l'utilisateur a changé d'organisation entre-temps
      sites.value = list;
      if (!list.some((site) => site.id === filters.site)) filters.site = list[0]?.id ?? '';
      applyDefaultPeriod();
    } catch (caught) {
      catalogError.value = errorMessage(caught);
    }
  }

  // Dates vides : on propose les jours couverts par les données du site.
  function applyDefaultPeriod() {
    const range = currentSite.value?.dataRange;
    if (!range) return;
    if (!filters.from) filters.from = range.from;
    if (!filters.to) filters.to = range.to;
  }

  // Charge la série. La requête précédente est annulée : sinon, une réponse lente arrivée en
  // dernier pourrait afficher les chiffres d'un autre site (« course » entre requêtes).
  let controller: AbortController | null = null;
  async function loadSeries() {
    controller?.abort();
    const request = seriesRequest.value;
    if (request === null) {
      series.value = null;
      return;
    }
    const mine = new AbortController();
    controller = mine;
    seriesLoading.value = true;
    seriesError.value = '';
    try {
      series.value = await fetchSeries(request, mine.signal);
    } catch (caught) {
      if (mine.signal.aborted) return; // annulée volontairement : ce n'est pas une erreur
      series.value = null;
      seriesError.value = errorMessage(caught);
    } finally {
      if (controller === mine) seriesLoading.value = false;
    }
  }

  // ─── Effets ─────────────────────────────────────────────────────────────────
  watch(filters, () => writeFiltersToUrl(filters), { deep: true });
  // On surveille la demande sous forme de texte : on ne recharge que si elle a VRAIMENT changé.
  watch(() => JSON.stringify(seriesRequest.value), loadSeries, { immediate: true });

  return {
    organisations, sites, catalogError, filters, series, seriesLoading, seriesError, currentSite,
    loadOrganisations, selectOrganisation, selectSite, setPeriod, setGranularity, setTab,
  };
});
