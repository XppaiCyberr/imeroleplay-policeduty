<?php
declare(strict_types=1);

header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

$cssV      = @filemtime(__DIR__ . '/assets/styles.css') ?: time();
$jsV       = @filemtime(__DIR__ . '/assets/app.js') ?: time();
$deputiesV = @filemtime(__DIR__ . '/deputies.json') ?: time();
?><!DOCTYPE html>
<html lang="en" data-theme="dark" data-deputies-v="<?= htmlspecialchars((string)$deputiesV, ENT_QUOTES, 'UTF-8') ?>">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ABSENSI IME POLICE — Duty Tracker</title>
  <meta name="description" content="Compact monochrome duty roster and attendance tracker for IME Police powered directly by Looker Studio data.">
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23090a0c'/%3E%3Ccircle cx='16' cy='16' r='6' fill='%233fb950'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="assets/styles.css?v=<?= htmlspecialchars((string)$cssV, ENT_QUOTES, 'UTF-8') ?>">
</head>
<body>
  <div id="topProgress" class="top-progress" aria-hidden="true"></div>

  <!-- Slim Top Donators Ribbon (BagiBagi) -->
  <aside class="donator-bar" id="donatorBar" aria-label="Top donators" hidden>
    <div class="donator-bar-inner">
      <span class="donator-bar-label">
        <span class="donator-star" aria-hidden="true">★</span>
        <span>TOP DONATORS</span>
      </span>
      <div class="donator-list" id="donatorList" role="list"></div>
      <a
        href="https://bagibagi.co/xppaicyberr"
        target="_blank"
        rel="noopener noreferrer"
        class="donator-cta"
        id="donatorCtaLink"
        title="Support via BagiBagi"
      >Donate ↗</a>
    </div>
  </aside>

  <!-- Sticky Compact Topbar (mdt.xpp.wtf style) -->
  <header class="topbar">
    <div class="topbar-inner">
      <a href="./" class="brand" title="Reset view">
        <span class="status-dot" id="statusDot" aria-hidden="true"></span>
        <span>ABSENSI IME POLICE</span>
      </a>

      <span class="stats-pill" id="syncPill" title="Dataset status">loading…</span>
      <span class="stats-pill stats-pill-muted" id="syncTimePill" hidden></span>

      <div class="controls">
        <button type="button" class="ctrl ctrl-btn" id="manageDeputiesBtn" title="View or edit deputies roster (badge, rank, station)">
          <span class="admin-dot" id="adminStatusDot" aria-hidden="true"></span>
          <span>Manage Deputies</span>
        </button>

        <button type="button" class="ctrl ctrl-btn" id="refreshBtn" title="Bypass cache and fetch fresh data">
          <svg class="icon-refresh" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
            <path d="M3 3v5h5"/>
            <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
            <path d="M16 16h5v5"/>
          </svg>
          <span>Refresh</span>
        </button>

        <div class="ctrl-group" role="group" aria-label="Export filtered rows">
          <button type="button" class="ctrl ctrl-btn" id="exportCsvBtn" title="Export current filtered & sorted rows as CSV">CSV</button>
          <button type="button" class="ctrl ctrl-btn" id="exportJsonBtn" title="Export current filtered & sorted rows as JSON">JSON</button>
        </div>

        <a
          class="ctrl ctrl-btn"
          id="sourceLink"
          href="https://datastudio.google.com/reporting/12f2750f-a5f9-4515-a89c-8d1c29bf7b86/page/ZXKFG"
          target="_blank"
          rel="noopener noreferrer"
          title="Open original Looker Studio report"
        >Source ↗</a>

        <button type="button" class="ctrl ctrl-icon" id="themeToggleBtn" aria-label="Toggle light or dark theme" title="Toggle theme">
          <span class="icon-sun" aria-hidden="true">☀</span>
          <span class="icon-moon" aria-hidden="true">☾</span>
        </button>
      </div>
    </div>
  </header>

  <!-- Slim Date-Range Filter Strip (directly below topbar) -->
  <section class="subbar" aria-label="Date range filter">
    <div class="subbar-inner">
      <div class="preset-seg" id="presetButtons" role="group" aria-label="Date range presets">
        <button type="button" class="seg-btn active" data-preset="all">All</button>
        <button type="button" class="seg-btn" data-preset="today">Today</button>
        <button type="button" class="seg-btn" data-preset="yesterday">Yesterday</button>
        <button type="button" class="seg-btn" data-preset="7d">7d</button>
        <button type="button" class="seg-btn" data-preset="14d">14d</button>
        <button type="button" class="seg-btn" data-preset="30d">30d</button>
        <button type="button" class="seg-btn" data-preset="this_week">This Wk</button>
        <button type="button" class="seg-btn" data-preset="last_week">Last Wk</button>
        <button type="button" class="seg-btn" data-preset="this_month">This Mo</button>
        <button type="button" class="seg-btn" data-preset="last_month">Last Mo</button>
      </div>

      <form class="date-form" id="customDateForm" novalidate>
        <input type="date" class="ctrl ctrl-date" id="startDateInput" name="start" aria-label="Start date" title="Start date">
        <span class="date-sep" aria-hidden="true">→</span>
        <input type="date" class="ctrl ctrl-date" id="endDateInput" name="end" aria-label="End date" title="End date">
        <button type="submit" class="btn-primary" id="applyDateBtn">Apply</button>
        <button type="button" class="ctrl ctrl-btn" id="resetDateBtn">Reset</button>
      </form>
    </div>
  </section>

  <!-- Main Compact Workspace -->
  <main class="workspace">
    <!-- Error Banner -->
    <div class="error-banner" id="errorBanner" role="alert" hidden>
      <span id="errorText">Failed to load data.</span>
      <button type="button" class="adm-act" id="retryBtn">Retry</button>
    </div>

    <!-- Compact Monochrome Metric Strip -->
    <section class="metric-strip" aria-label="Summary statistics">
      <div class="metric-cell">
        <span class="metric-lbl" id="kpiOfficersLbl">ROSTER</span>
        <div class="metric-main">
          <strong class="metric-val" id="kpiOfficers">—</strong>
          <span class="metric-sub" id="kpiOfficersSub">loading…</span>
        </div>
      </div>

      <div class="metric-cell">
        <span class="metric-lbl">TOTAL DUTY</span>
        <div class="metric-main">
          <strong class="metric-val" id="kpiTotalDuration">—</strong>
          <span class="metric-sub" id="kpiTotalHoursSub">—</span>
        </div>
      </div>

      <div class="metric-cell">
        <span class="metric-lbl">TOTAL SHIFTS</span>
        <div class="metric-main">
          <strong class="metric-val" id="kpiTotalRecords">—</strong>
          <span class="metric-sub" id="kpiAvgShiftsSub">—</span>
        </div>
      </div>

      <div class="metric-cell">
        <span class="metric-lbl">AVG / OFFICER</span>
        <div class="metric-main">
          <strong class="metric-val" id="kpiAvgDuration">—</strong>
          <span class="metric-sub" id="kpiTopOfficerSub">—</span>
        </div>
      </div>

      <div class="metric-cell metric-cell-range">
        <span class="metric-lbl">RANGE</span>
        <div class="metric-main">
          <span class="range-tag" id="activeRangeBadge">All Time</span>
        </div>
      </div>
    </section>

    <!-- Main Data Panel -->
    <section class="panel" aria-label="Duty attendance table">
      <div class="panel-head">
        <div class="search-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="search"
            id="searchInput"
            placeholder="Search Citizen ID or Player Name…"
            autocomplete="off"
            spellcheck="false"
            aria-label="Search officers by Citizen ID or Player Name"
          >
          <button type="button" class="search-clear" id="searchClearBtn" aria-label="Clear search" hidden>×</button>
          <kbd class="search-kbd" id="searchKbd">/</kbd>
        </div>

        <div class="panel-head-right">
          <label class="ctrl ctrl-toggle" id="deputiesToggleLabel" title="Filter roster to deputies listed in deputies.json">
            <input type="checkbox" id="deputiesOnlyToggle">
            <span class="toggle-dot" aria-hidden="true"></span>
            <span>Deputies Only</span>
          </label>

          <button type="button" class="ctrl ctrl-btn ctrl-admin-add" id="quickAddDeputyBtn" title="Add a new deputy to deputies.json" hidden>+ Add Deputy</button>

          <div class="deputy-subfilters" id="deputySubfilters" hidden>
            <select id="stationFilterSelect" class="ctrl ctrl-select ctrl-subfilter" aria-label="Filter by deputy station" title="Filter by station">
              <option value="">All Stations</option>
            </select>
            <select id="rankFilterSelect" class="ctrl ctrl-select ctrl-subfilter" aria-label="Filter by deputy rank" title="Filter by rank">
              <option value="">All Ranks</option>
            </select>
          </div>

          <label class="ctrl ctrl-toggle" title="Combine rows that share the same Citizen ID (e.g. officers who changed character names)">
            <input type="checkbox" id="mergeIdToggle">
            <span class="toggle-dot" aria-hidden="true"></span>
            <span>Merge ID</span>
          </label>

          <select id="pageSizeSelect" class="ctrl ctrl-select" aria-label="Rows per page" title="Rows per page">
            <option value="50">50 / pg</option>
            <option value="100" selected>100 / pg</option>
            <option value="250">250 / pg</option>
            <option value="all">All rows</option>
          </select>

          <span class="meta-text" id="sortSummary">sort: duration ↓</span>
        </div>
      </div>

      <div class="table-scroll" id="tableScroll">
        <table class="duty-table" id="dutyTable">
          <thead>
            <tr>
              <th class="col-rank sortable" data-sort="rank" tabindex="0" role="button" aria-sort="none">
                <span class="th-inner"># <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-badge col-deputy-only sortable" data-sort="badge" tabindex="0" role="button" aria-sort="none" hidden>
                <span class="th-inner">Badge <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-cid sortable" data-sort="citizenId" tabindex="0" role="button" aria-sort="none">
                <span class="th-inner">Citizen ID <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-name sortable" data-sort="playerName" tabindex="0" role="button" aria-sort="none">
                <span class="th-inner">Player Name <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-dep-rank col-deputy-only sortable" data-sort="deputyRankOrder" tabindex="0" role="button" aria-sort="none" hidden>
                <span class="th-inner">Rank <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-station col-deputy-only sortable" data-sort="station" tabindex="0" role="button" aria-sort="none" hidden>
                <span class="th-inner">Station <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-num sortable" data-sort="recordCount" tabindex="0" role="button" aria-sort="none">
                <span class="th-inner">Shifts <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-num sortable" data-sort="avgShiftSeconds" tabindex="0" role="button" aria-sort="none">
                <span class="th-inner">Avg / Shift <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-dur sortable active-sort" data-sort="durationSeconds" tabindex="0" role="button" aria-sort="descending">
                <span class="th-inner">Duty Duration <span class="sort-arrow" aria-hidden="true"></span></span>
              </th>
              <th class="col-actions col-admin-only" hidden>
                <span class="th-inner">Action</span>
              </th>
            </tr>
          </thead>
          <tbody id="tableBody">
            <!-- Populated by app.js -->
          </tbody>
        </table>
      </div>

      <div class="panel-foot">
        <div class="foot-left">
          <span id="resultSummary">Loading…</span>
        </div>
        <div class="pagination-controls" id="paginationControls">
          <span class="foot-page-info" id="pageInfo">—</span>
          <button type="button" class="adm-act" id="firstPageBtn" title="First page">«</button>
          <button type="button" class="adm-act" id="prevPageBtn">‹</button>
          <span class="page-indicator" id="pageIndicator">1/1</span>
          <button type="button" class="adm-act" id="nextPageBtn">›</button>
          <button type="button" class="adm-act" id="lastPageBtn" title="Last page">»</button>
        </div>
      </div>
    </section>
  </main>

  <!-- Footer matching mdt.xpp.wtf -->
  <footer class="site-footer">
    <div class="footer-inner">
      <div class="footer-brand">
        Created by <strong>xppaicyber</strong> hasil mecutin Gemini &amp; Claude
      </div>

      <div class="footer-donate">
        <span class="footer-label">Donate:</span>
        <a href="https://bagibagi.co/xppaicyberr" target="_blank" rel="noopener noreferrer" class="footer-link">bagibagi.co/xppaicyberr ↗</a>
        <span class="footer-sep" aria-hidden="true">•</span>
        <span class="footer-crypto">
          <span class="crypto-addr" title="0xE11018C82D4405bDBc7414eC988Fd08351666666">0xE110...6666</span>
          <button
            type="button"
            class="copy-inline-footer"
            id="copyFooterWalletBtn"
            data-addr="0xE11018C82D4405bDBc7414eC988Fd08351666666"
            title="Copy full wallet address"
          >copy</button>
        </span>
      </div>

      <div class="footer-actions">
        <a href="https://mdt.xpp.wtf/" target="_blank" rel="noopener noreferrer" class="footer-about-btn">MDT Tool ↗</a>
        <button type="button" class="footer-about-btn" id="footerAboutBtn">About</button>
        <a href="https://github.com/XppaiCyberr/imeroleplay-policeduty" target="_blank" rel="noopener noreferrer" class="footer-about-btn">GitHub ↗</a>
      </div>
    </div>
  </footer>

  <!-- About Modal (mdt.xpp.wtf style) -->
  <div class="modal-backdrop" id="aboutModal" hidden>
    <div class="admin-modal" role="dialog" aria-modal="true" aria-labelledby="aboutModalTitle">
      <div class="modal-head">
        <strong id="aboutModalTitle">About — ABSENSI IME POLICE</strong>
        <button type="button" class="adm-act" id="closeAboutBtn" aria-label="Close modal">✕</button>
      </div>
      <div class="modal-body">
        <p>Lightweight monochrome duty attendance viewer for <strong>IME Police</strong>. Queries the public Looker Studio report directly via <code>api/duty.php</code> with server-side caching — no extension or login required.</p>
        <div class="about-list">
          <div class="about-row"><kbd>/</kbd><span>Focus instant search (Citizen ID or Player Name)</span></div>
          <div class="about-row"><kbd>Esc</kbd><span>Clear search or close dialog</span></div>
          <div class="about-row"><kbd>Deputies</kbd><span>Filter attendance to deputies listed in <code>deputies.json</code></span></div>
          <div class="about-row"><kbd>Manage</kbd><span>Unlock admin mode to add or edit deputy badge, rank, and station</span></div>
          <div class="about-row"><kbd>Merge ID</kbd><span>Combine duplicate Citizen IDs from character name changes</span></div>
          <div class="about-row"><kbd>Click ID</kbd><span>Copy Citizen ID straight to clipboard</span></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Manage Deputies Roster Modal -->
  <div class="modal-backdrop" id="rosterModal" hidden>
    <div class="admin-modal roster-modal" role="dialog" aria-modal="true" aria-labelledby="rosterModalTitle">
      <div class="modal-head">
        <div class="modal-head-left">
          <strong id="rosterModalTitle">Manage Deputies</strong>
          <span class="stats-pill" id="rosterModalCount">0</span>
          <span class="stats-pill stats-pill-muted" id="rosterAdminBadge">read-only</span>
        </div>
        <div class="modal-head-right">
          <button type="button" class="adm-act" id="lockAdminBtn" title="Lock admin mode" hidden>Lock</button>
          <button type="button" class="adm-act" id="closeRosterModalBtn" aria-label="Close roster modal">✕</button>
        </div>
      </div>

      <div class="admin-unlock-bar" id="adminUnlockBar">
        <form class="admin-unlock-form" id="adminUnlockForm" novalidate>
          <input
            type="password"
            id="adminPasswordInput"
            class="form-input"
            placeholder="Enter admin password to add, edit, or remove deputies…"
            autocomplete="current-password"
            aria-label="Admin password"
          >
          <button type="submit" class="btn-primary" id="adminUnlockBtn">Unlock</button>
        </form>
        <div class="form-error" id="adminUnlockError" role="alert" hidden></div>
      </div>

      <div class="roster-toolbar">
        <div class="search-wrap roster-search-wrap">
          <svg class="search-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="search"
            id="rosterSearchInput"
            class="form-input roster-search-input"
            placeholder="Filter deputies by badge, name, rank, or station…"
            autocomplete="off"
            spellcheck="false"
            aria-label="Filter deputies roster"
          >
        </div>
        <button type="button" class="btn-primary" id="rosterAddBtn" hidden>+ Add Deputy</button>
      </div>

      <div class="roster-list-wrap" id="rosterListWrap">
        <div class="roster-list" id="rosterList"></div>
      </div>
    </div>
  </div>

  <!-- Add / Edit Deputy Form Modal -->
  <div class="modal-backdrop modal-backdrop-top" id="deputyFormModal" hidden>
    <div class="admin-modal deputy-form-modal" role="dialog" aria-modal="true" aria-labelledby="deputyFormTitle">
      <div class="modal-head">
        <strong id="deputyFormTitle">Add Deputy</strong>
        <button type="button" class="adm-act" id="closeDeputyFormBtn" aria-label="Close deputy form">✕</button>
      </div>
      <form class="deputy-form" id="deputyForm" novalidate>
        <div class="form-error" id="deputyFormError" role="alert" hidden></div>

        <div class="form-grid-2">
          <label class="form-field">
            <span class="form-label">Badge</span>
            <input type="text" id="depBadgeInput" class="form-input mono" required maxlength="24" placeholder="e.g. 61099" autocomplete="off" spellcheck="false">
          </label>
          <label class="form-field">
            <span class="form-label">Full Name</span>
            <input type="text" id="depNameInput" class="form-input" required maxlength="100" placeholder="e.g. John Doe" autocomplete="off" spellcheck="false">
          </label>
        </div>

        <label class="form-field">
          <span class="form-label">Rank</span>
          <input type="text" id="depRankInput" class="form-input" list="depRankDatalist" required maxlength="80" placeholder="Select or type a new rank…" autocomplete="off">
          <span class="form-hint">Pick an existing rank or type a brand-new rank name.</span>
        </label>

        <label class="form-field">
          <span class="form-label">Station / Bureau</span>
          <input type="text" id="depStationInput" class="form-input" list="depStationDatalist" required maxlength="100" placeholder="Select or type a new station…" autocomplete="off">
          <span class="form-hint">Pick an existing station/bureau or type a brand-new one.</span>
        </label>

        <datalist id="depRankDatalist"></datalist>
        <datalist id="depStationDatalist"></datalist>

        <div class="form-foot">
          <div class="form-foot-left">
            <button type="button" class="btn-danger" id="depDeleteBtn" hidden>Remove</button>
          </div>
          <div class="form-foot-right">
            <button type="button" class="ctrl ctrl-btn" id="depCancelBtn">Cancel</button>
            <button type="submit" class="btn-primary" id="depSaveBtn">Save Deputy</button>
          </div>
        </div>
      </form>
    </div>
  </div>

  <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>

  <script type="module" src="assets/app.js?v=<?= htmlspecialchars((string)$jsV, ENT_QUOTES, 'UTF-8') ?>"></script>
</body>
</html>
