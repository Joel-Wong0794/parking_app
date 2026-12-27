import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Place } from '../shared/api-schemas';
import { roundCoord } from '../shared/domain/geo';
import { isUsable } from '../shared/domain/ranking';
import { formatSgWhen } from '../shared/domain/sg-time';
import { fetchAddressLabel } from './api';
import { formatRadius } from './format';
import { areaCenter, type Coverage, type MapArea } from './map/area';
import styles from './App.module.css';
import { APP_NAME } from './brand';
import { DurationPicker } from './filters/DurationPicker';
import { Filters } from './filters/Filters';
import { ListIcon, MapIcon, RefreshIcon } from './icons';
import { MapView, type MapApi } from './map/MapView';
import { mapOverlay, PICK_COUNT } from './results/MapOverlay';
import { ResultList, ResultSkeletons } from './results/ResultList';
import { resultsProblem } from './results/results-problem';
import { DataNotices, ResultsMessage, WIDEST_RADIUS } from './results/ResultsMessage';
import { useAnnouncement } from './results/useAnnouncement';
import { useCarparkResults } from './results/useCarparkResults';
import { QUICK_PICKS } from './search/quick-picks';
import { SearchBar } from './search/SearchBar';
import { useGeolocation, type GeoFix } from './search/useGeolocation';
import { useMediaQuery } from './useMediaQuery';
import { MAP_AREA_LABEL, useSearchState, type Destination } from './useSearchState';

type View = 'list' | 'map';
type Selection = { id: string | null; chosenIn: string | null };
type AreaChoice = { area: MapArea; destination: Destination | null; radius: number };

/** Destinations are re-read from the URL, so compare what they are, not which object they are. */
const sameDestination = (a: Destination | null, b: Destination | null) =>
  a === b || (a !== null && b !== null && a.lat === b.lat && a.lng === b.lng && a.label === b.label);

export function App() {
  const [state, update] = useSearchState();
  const [origin, setOrigin] = useState<GeoFix | null>(null);
  // Phones open on the map; wider screens show both, so the view only matters below 768px.
  const [view, setView] = useState<View>('map');
  // `chosenIn` is the search the user picked it in themselves; null when it was selected for them.
  const [selection, setSelection] = useState<Selection>({ id: null, chosenIn: null });
  const selectedId = selection.id;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const { destination } = state;
  // A map area the user chose to search. It belongs to the destination and radius it was chosen
  // with, so a new search, a radius change or the back button returns to "around the destination".
  const [areaChoice, setAreaChoice] = useState<AreaChoice | null>(null);
  const area =
    areaChoice && sameDestination(areaChoice.destination, destination) && areaChoice.radius === state.radius
      ? areaChoice.area
      : null;
  const isPhone = useMediaQuery('(max-width: 767px)');
  const mapVisible = !isPhone || view === 'map';
  const mapApi = useRef<MapApi | null>(null);
  const { supported: canLocate, locating, error: locationError, locate, clearError } = useGeolocation();
  const results = useCarparkResults(state, area);
  const { holdOrder, updatePicks, orderKey } = results;
  /** Ranks again and starts at the first pick, whatever was selected. */
  const startOver = useCallback(() => {
    setSelection((current) => ({ ...current, chosenIn: null }));
    updatePicks();
  }, [updatePicks]);
  const announcement = useAnnouncement(results.dataUpdatedAt);

  const coverage = useMemo<Coverage | null>(
    () => (area ? { area } : destination ? { center: destination, radius: state.radius } : null),
    [area, destination, state.radius],
  );

  const searchArea = useCallback(
    (next: MapArea) => {
      // Before any search there is no destination: the area's centre becomes one, so the list, walking
      // distances and the URL work as they do after a search.
      const center = areaCenter(next);
      const target: Destination = destination ?? {
        lat: roundCoord(center.lat),
        lng: roundCoord(center.lng),
        label: MAP_AREA_LABEL,
        source: 'search',
      };
      if (!destination) update({ destination: target });
      setAreaChoice({ area: next, destination: target, radius: state.radius });
    },
    [destination, state.radius, update],
  );

  const selectPlace = useCallback(
    (place: Place) => {
      clearError();
      update({ destination: { lat: place.lat, lng: place.lng, label: place.label, source: 'search' } });
      // Picking the same place again is a new search too: rank again, from the first pick.
      startOver();
    },
    [clearError, update, startOver],
  );

  const locateMe = useCallback(async () => {
    const fix = await locate();
    if (!fix) return;
    setOrigin(fix);
    startOver();
    const point = { lat: roundCoord(fix.lat), lng: roundCoord(fix.lng) };
    const here: Destination = { ...point, label: 'Current location', source: 'location' };
    update({ destination: here });
    // With the map on screen, centre it on you and show every carpark in view (the list shows the radius).
    const view = mapVisible ? mapApi.current?.centreOn(fix) : undefined;
    setAreaChoice(view ? { area: view, destination: here, radius: state.radius } : null);
    try {
      const { label } = await fetchAddressLabel(point);
      if (!label) return;
      const named: Destination = { ...point, label, source: 'location' };
      update({ destination: named });
      // The area belongs to this place, so it follows the new label.
      setAreaChoice((choice) =>
        choice && sameDestination(choice.destination, here) ? { ...choice, destination: named } : choice,
      );
    } catch {
      // Keep the "Current location" label.
    }
  }, [locate, update, startOver, mapVisible, state.radius]);

  // Tapping a pin or clicking a list card selects the carpark in both. On phones neither switches the
  // view: a pin's card floats over the map, and "Show on map" is the way from the list to the map.
  const selectCarpark = useCallback(
    (id: string | null) => {
      holdOrder();
      setSelection({ id, chosenIn: id === null ? null : orderKey });
    },
    [holdOrder, orderKey],
  );
  const clearSelection = useCallback(() => selectCarpark(null), [selectCarpark]);

  const showOnMap = useCallback(
    (id: string) => {
      selectCarpark(id);
      setView('map');
    },
    [selectCarpark],
  );

  // Until the order is held, the first of the suggested carparks that can be used is the selected one. A new
  // search, filter or sort, and "Update", rank again and so select again. Refresh ranks again too, but keeps
  // a carpark the user chose: they asked for new figures, not for another carpark.
  const { ranked, held } = results;
  useEffect(() => {
    if (held || !ranked?.main.some(isUsable)) return;
    const first = ranked.main.slice(0, PICK_COUNT).find(isUsable) ?? ranked.main[0]!;
    const isListed = (id: string | null) =>
      [...ranked.main, ...ranked.unavailable].some((row) => row.id === id);
    setSelection((current) =>
      current.chosenIn === orderKey && isListed(current.id) ? current : { id: first.id, chosenIn: null },
    );
  }, [held, orderKey, ranked]);

  const mapRows = useMemo(
    () => (results.ranked ? [...results.ranked.main, ...results.ranked.unavailable] : []),
    [results.ranked],
  );
  const pickIds = useMemo(
    () => new Set(results.ranked?.main.slice(0, PICK_COUNT).map((row) => row.id)),
    [results.ranked],
  );
  const fetchedAt = results.availability ? new Date(results.availability.fetchedAt) : null;

  // Shown in the list and, on phones, over the map.
  const refresh = () => void results.refresh();
  const within = area ? 'in this map area' : `within ${formatRadius(state.radius)}`;
  const problem = results.ranked && resultsProblem(results.ranked);
  const message = problem && (
    <ResultsMessage
      problem={problem}
      within={within}
      filteredOut={results.ranked!.filteredOut}
      freeOnly={state.freeOnly}
      nightOnly={state.nightOnly}
      onClearFilters={() => update({ freeOnly: false, nightOnly: false })}
      onWiden={!area && state.radius < WIDEST_RADIUS ? () => update({ radius: WIDEST_RADIUS }) : undefined}
    />
  );
  const dataNotices = (
    <DataNotices
      error={results.error !== null}
      delayedSince={results.availability?.stale ? fetchedAt : null}
      olderQuery={results.showingOlderQuery}
      onRetry={refresh}
    />
  );
  const picksChangedButton = results.picksChanged && (
    <button type="button" className={`btn ${styles.picksChanged}`} onClick={startOver}>
      Picks changed · Update
    </button>
  );
  const phoneMap =
    isPhone && view === 'map' && destination
      ? mapOverlay({
          results,
          selectedId,
          isChosen: selection.chosenIn === orderKey,
          hours: state.hours,
          sort: state.sort,
          origin,
          onSelect: selectCarpark,
          message,
          notices: (
            <>
              {dataNotices}
              {picksChangedButton}
            </>
          ),
        })
      : null;

  return (
    <div className={styles.app} data-view={view}>
      <header className={styles.header}>
        <h1 className={styles.brand}>{APP_NAME}</h1>
        {fetchedAt && (
          <div className={styles.updated}>
            <span className="tabular">Checked {formatSgWhen(fetchedAt, new Date())}</span>
            <button
              type="button"
              className="btn btn-icon"
              aria-label="Refresh availability"
              onClick={refresh}
            >
              <RefreshIcon />
            </button>
          </div>
        )}
      </header>

      <div className={styles.layout}>
        <section className={styles.panel} aria-label="Search and results">
          <div className={styles.controls}>
            <SearchBar
              key={destination?.label ?? ''}
              initialText={destination?.label ?? ''}
              usingLocation={destination?.source === 'location'}
              locationSupported={canLocate}
              locating={locating}
              onSelectPlace={selectPlace}
              onUseLocation={locateMe}
            />
            {locationError && (
              <p className={styles.notice} role="alert">
                {locationError}
              </p>
            )}
            <div className={styles.controlsRow}>
              <DurationPicker hours={state.hours} onChange={(hours) => update({ hours })} />
              <Filters state={state} onChange={update} />
            </div>
          </div>

          {/* The results list is its own scroll area, so it must be reachable and scrollable by keyboard. */}
          {/* Any use of it holds the order. Not "scroll", which also fires when a card is scrolled into view. */}
          {/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
          <div
            className={styles.results}
            tabIndex={0}
            role="region"
            aria-label="Results"
            onPointerDown={holdOrder}
            onWheel={holdOrder}
            onKeyDown={holdOrder}
          >
            {/* eslint-enable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */}
            {dataNotices}

            {!destination && (
              <div className={styles.intro}>
                <p>Enter where you're going to see nearby carparks.</p>
                <h2 className={styles.introHeading}>Try a destination</h2>
                <ul className={styles.picks}>
                  {QUICK_PICKS.map((place) => (
                    <li key={place.label}>
                      <button type="button" className={styles.pick} onClick={() => selectPlace(place)}>
                        {place.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {results.isLoading && (
              <>
                <p className="visually-hidden">Loading carparks</p>
                <ResultSkeletons />
              </>
            )}

            {destination && results.ranked && (
              <>
                {area && (
                  <div className={styles.notice}>
                    <p>
                      Showing every carpark in the map area you chose. Walking distances are from your
                      destination.
                    </p>
                    <button type="button" className="btn" onClick={() => setAreaChoice(null)}>
                      Back to {formatRadius(state.radius)} around destination
                    </button>
                  </div>
                )}
                {picksChangedButton}
                <ResultList
                  main={results.ranked.main}
                  trends={results.trends}
                  unavailable={results.ranked.unavailable}
                  message={message}
                  within={within}
                  hours={state.hours}
                  sort={state.sort}
                  origin={origin}
                  selectedId={selectedId}
                  pinnedId={results.ranked.pinnedId}
                  pinnedMoved={results.ranked.pinnedMoved}
                  dimmed={results.isRefreshing}
                  onHover={setHoveredId}
                  onShowOnMap={showOnMap}
                  onSelect={selectCarpark}
                />
              </>
            )}
          </div>
        </section>

        <section className={styles.mapPane} aria-label="Map">
          <MapView
            destination={destination}
            origin={origin}
            rows={mapRows}
            selectedId={selectedId}
            hoveredId={hoveredId}
            coverage={coverage}
            active={mapVisible}
            apiRef={mapApi}
            onSelect={selectCarpark}
            onSearchArea={searchArea}
            onLocate={canLocate ? locateMe : undefined}
            pickIds={pickIds}
            overlay={phoneMap?.overlay}
            overlayControls={phoneMap?.controls}
            onMapClick={isPhone ? clearSelection : undefined}
          />
        </section>
      </div>

      <nav className={styles.tabbar} aria-label="View">
        <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
          <ListIcon />
          List
        </button>
        <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
          <MapIcon />
          Map
        </button>
      </nav>

      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
