const app = document.querySelector("#app");

const state = {
  user: null,
  dashboard: null,
  page: "overview",
  selectedFund: null,
  fundProfileOpen: false,
  fundProfiles: {},
  fundPerformances: {},
  selectedStock: null,
  stockLensFilter: "all",
  stockTagFilterOpen: false,
  stockTagFilters: {
    ownership: [],
    industry: [],
    concept: []
  },
  stockTagDraftFilters: {
    ownership: [],
    industry: [],
    concept: []
  },
  stockRangeFilterOpen: false,
  stockRangeFilters: {
    new: { operator: "", value: "" },
    increase: { operator: "", value: "" },
    decrease: { operator: "", value: "" },
    exit: { operator: "", value: "" },
    returnDirection: ""
  },
  stockRangeDraftFilters: {
    new: { operator: "", value: "" },
    increase: { operator: "", value: "" },
    decrease: { operator: "", value: "" },
    exit: { operator: "", value: "" },
    returnDirection: ""
  },
  stockActionFilter: "all",
  stockSortKey: "active",
  stockSortDirection: "desc",
  stockInsights: {},
  stockInsightsHydrating: false,
  stockInsightHydrationRun: 0,
  stockInsightProgress: { loaded: 0, total: 0 },
  fundPerformancesHydrating: false,
  scrollPositions: {},
  pendingScrollResets: new Set(),
  pendingSelectedStockReveal: false,
  renderedPage: null,
  changeFilter: "all",
  toast: "",
  catalogQuery: "",
  periodFilter: "latest",
  periodDropdownOpen: false,
  lastUserInteractionAt: 0
};

const navItems = [
  ["overview", "总览", "chart"],
  ["funds", "基金跟踪", "target"],
  ["changes", "持仓变动", "swap"],
  ["stocks", "股票视角", "stocks"],
  ["alerts", "告警", "bell"],
  ["users", "用户架构", "users"],
  ["sources", "数据源", "database"],
  ["settings", "部署设置", "settings"]
];

const actionText = {
  all: "全部",
  new: "新增",
  increase: "加仓",
  decrease: "减仓",
  exit: "退出",
  unchanged: "持平"
};

const stockLensActions = ["new", "increase", "decrease", "exit"];
let drawerHoverBound = false;
let pageHydrationTimer = null;
let managerReturnObserver = null;
const pageRenderTimers = new Map();

const fundDiscoverySectors = [
  ["technology", "科技"],
  ["newEnergy", "新能源"],
  ["healthcare", "医药"],
  ["consumer", "消费"],
  ["finance", "金融"],
  ["advancedManufacturing", "高端制造"],
  ["hongKong", "港股"]
];

const fundDiscoveryIndustries = [
  ["semiconductor", "半导体"],
  ["communication", "通信"],
  ["computer", "计算机"],
  ["electronics", "电子"],
  ["powerEquipment", "电力设备"],
  ["pharmaBio", "医药生物"],
  ["consumer", "消费"],
  ["nonBankFinance", "非银金融"],
  ["bank", "银行"],
  ["military", "国防军工"],
  ["machinery", "机械设备"],
  ["materials", "新材料"]
];

const fundDiscoveryConcepts = [
  ["ai", "人工智能"],
  ["aiCompute", "AI算力"],
  ["robotics", "机器人"],
  ["lowAltitude", "低空经济"],
  ["chipLocalization", "芯片国产替代"],
  ["solidBattery", "固态电池"],
  ["energyStorage", "储能"],
  ["photovoltaic", "光伏"],
  ["innovativeDrug", "创新药"],
  ["cxo", "CXO"],
  ["stateOwnedReform", "国企改革"],
  ["dividend", "红利低波"],
  ["hShares", "沪港深"],
  ["qdii", "QDII"]
];

const fundDiscoveryPeriods = [
  ["month", "近一月"],
  ["quarter", "近三月"],
  ["halfYear", "近六月"],
  ["year", "近一年"],
  ["thisYear", "今年以来"],
  ["sinceInception", "成立以来"]
];

const stockOwnershipMap = {
  "600519": ownershipMeta("地方国资委", "地方国资"),
  "000858": ownershipMeta("地方国资委", "地方国资"),
  "000568": ownershipMeta("地方国资委", "地方国资"),
  "600809": ownershipMeta("地方国资委", "地方国资"),
  "00883": ownershipMeta("国资委", "央企控股"),
  "002304": ownershipMeta("地方国资委", "地方国资"),
  "000596": ownershipMeta("地方国资委", "地方国资"),
  "603369": ownershipMeta("地方国资委", "地方国资"),
  "002415": ownershipMeta("国资委", "央企系"),
  "601318": ownershipMeta("无", "公众公司"),
  "600036": ownershipMeta("无", "招商局系参股"),
  "300750": ownershipMeta("无", "民营控股"),
  "002594": ownershipMeta("无", "民营控股"),
  "00700": ownershipMeta("无", "港股民营"),
  "03690": ownershipMeta("无", "港股民营"),
  "09988": ownershipMeta("无", "港股民营"),
  "09987": ownershipMeta("无", "外资/公众"),
  "06618": ownershipMeta("无", "港股民营"),
  "002027": ownershipMeta("无", "民营控股"),
  "300760": ownershipMeta("无", "民营控股"),
  "603259": ownershipMeta("无", "民营控股"),
  "688111": ownershipMeta("无", "民营控股"),
  "300124": ownershipMeta("无", "民营控股"),
  "600570": ownershipMeta("无", "民营控股"),
  "002475": ownershipMeta("无", "民营控股"),
  "01810": ownershipMeta("无", "港股民营"),
  "02269": ownershipMeta("无", "港股民营"),
  "09618": ownershipMeta("无", "港股民营"),
  "002352": ownershipMeta("无", "民营控股")
};

const stockRangeFilterActions = [
  ["new", "新增"],
  ["increase", "增持"],
  ["decrease", "减持"],
  ["exit", "退出"]
];

const stockTagFilterGroups = [
  ["ownership", "国资属性"],
  ["industry", "行业"],
  ["concept", "概念"]
];

const stockRangeOperators = [
  ["", "不限"],
  ["lt", "<"],
  ["lte", "<="],
  ["eq", "="],
  ["gte", ">="],
  ["gt", ">"]
];

const stockReturnDirectionOptions = [
  ["", "不限"],
  ["positive", "为正"],
  ["negative", "为负"]
];

const titleMap = {
  overview: ["基金持仓跟踪总览", "跟踪基金披露快照、持仓变化和集中交易信号"],
  funds: ["基金跟踪", "按基金查看最新披露期和上期持仓差异"],
  fundProfile: ["基金档案", "基金档案、基金经理和任职数据"],
  changes: ["持仓变动", "跨基金聚合新增、加仓、减仓和退出"],
  stocks: ["股票视角", "按个股聚合所有跟踪基金的新增、增持、减持和退出"],
  alerts: ["告警", "需要研究员关注的持仓变化和数据任务"],
  users: ["用户架构", "组织成员、角色权限和邀请流程"],
  sources: ["数据源", "披露解析、快照入库和同步任务状态"],
  settings: ["部署设置", "云端环境、保留周期和告警阈值"]
};

init();

async function init() {
  bindDrawerHover();
  try {
    const session = await api("/api/session");
    state.user = session.user;
    await loadDashboard();
  } catch {
    renderAuth();
  }
}

async function loadDashboard() {
  const params = new URLSearchParams();
  if (state.periodFilter && state.periodFilter !== "latest") params.set("period", state.periodFilter);
  state.dashboard = await api(`/api/dashboard${params.toString() ? `?${params.toString()}` : ""}`);
  state.user = state.dashboard.user;
  state.periodFilter = state.dashboard.filters?.period || "latest";
  const fundCodes = new Set(state.dashboard.funds.map((fund) => fund.code));
  if (!state.selectedFund || !fundCodes.has(state.selectedFund)) {
    state.selectedFund = state.dashboard.funds[0]?.code || null;
  }
  const stockItems = buildStockLensItems();
  if (!state.selectedStock || !stockItems.some((item) => item.stockCode === state.selectedStock)) {
    state.selectedStock = stockItems[0]?.stockCode || null;
  }
  renderShell();
}

function renderAuth() {
  app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-visual">
        <div class="auth-brand">
          <span class="brand-mark">${icon("chart")}</span>
          <span>AlphaFund Monitor</span>
        </div>
        <div class="auth-copy">
          <h1>公募基金持仓跟踪系统</h1>
          <p>输入基金代码建立跟踪池，自动对比最新披露期与上一期持仓，沉淀新增、加仓、减仓、退出和跨基金共振信号。</p>
        </div>
      </section>
      <section class="auth-card">
        <p class="eyebrow">WORKSPACE LOGIN</p>
        <h2>登录研究工作台</h2>
        <form id="loginForm">
          <label class="field">
            <span>邮箱</span>
            <input name="email" type="email" value="demo@fund.local" autocomplete="email" required />
          </label>
          <label class="field">
            <span>密码</span>
            <input name="password" type="password" value="demo1234" autocomplete="current-password" required />
          </label>
          <button class="primary-btn" type="submit">${icon("log-in")}登录</button>
          <p id="loginError" class="error"></p>
        </form>
        <div class="demo-box">
          <strong>演示账号</strong>
          <span>研究员：demo@fund.local / demo1234</span>
          <span>管理员：admin@fund.local / admin1234</span>
        </div>
      </section>
    </main>
  `;

  document.querySelector("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await api("/api/login", {
        method: "POST",
        body: {
          email: form.get("email"),
          password: form.get("password")
        }
      });
      state.user = data.user;
      await loadDashboard();
    } catch (error) {
      document.querySelector("#loginError").textContent = error.message || "登录失败";
    }
  });
}

function renderShell() {
  const preserveScroll = state.renderedPage === state.page;
  if (preserveScroll) {
    captureScrollRegions();
  } else {
    state.scrollPositions = {};
  }
  const [title, subtitle] = titleMap[state.page];
  const activePage = navActivePage(state.page);
  app.innerHTML = `
    <main class="app-shell">
      <aside class="sidebar">
        <div class="auth-brand">
          <span class="brand-mark">${icon("chart")}</span>
          <span>AlphaFund</span>
        </div>
        <nav class="nav">
          ${navItems.map(([key, label, name]) => `
            <button type="button" class="${activePage === key ? "active" : ""}" data-page="${key}" title="${label}">
              ${icon(name)}<span>${label}</span>
            </button>
          `).join("")}
        </nav>
        <div class="sidebar-footer">
          <strong>${escapeHtml(state.dashboard.settings.organizationName)}</strong>
          <p>Provider: ${escapeHtml(state.dashboard.providerStatus.active)}</p>
        </div>
      </aside>
      <section class="main">
        <header class="topbar">
          <div class="page-title">
            <h1>${title}</h1>
            <p>${subtitle}</p>
          </div>
          <div class="topbar-tools">
            ${renderPeriodFilter()}
            <form class="quick-add" id="quickAddForm">
              <input name="code" inputmode="numeric" maxlength="6" placeholder="输入基金代码，例如 001875" aria-label="基金代码" />
              <button class="icon-btn primary" type="submit" title="添加跟踪">${icon("plus")}</button>
            </form>
            <div class="user-chip">
              <span class="avatar">${escapeHtml(state.user.name.slice(0, 1))}</span>
              <div>
                <div class="strong">${escapeHtml(state.user.name)}</div>
                <div class="muted">${escapeHtml(state.user.role)}</div>
              </div>
              <button class="icon-btn" id="logoutBtn" type="button" title="退出登录">${icon("log-out")}</button>
            </div>
          </div>
        </header>
        <section class="content">${renderPage()}</section>
      </section>
    </main>
    ${state.toast ? `<div class="toast">${escapeHtml(state.toast)}</div>` : ""}
  `;
  bindShellEvents();
  state.renderedPage = state.page;
  restoreScrollRegions();
  schedulePageHydration(state.page);
}

function navActivePage(page) {
  return page === "fundProfile" ? "funds" : page;
}

function renderPeriodFilter() {
  const filters = state.dashboard?.filters || {};
  const periods = filters.availablePeriods || [];
  const currentLabel = state.periodFilter === "latest"
    ? "最新披露"
    : disclosurePeriodText(periods.find((period) => period.value === state.periodFilter)?.label || state.periodFilter);
  const options = periods.map((period) => ({
    value: period.value,
    label: disclosurePeriodText(period.label || period.value),
    meta: `${period.asOfDate || "披露日期待同步"} · ${period.funds} 只`
  }));
  return `
    <div class="period-filter ${state.periodDropdownOpen ? "open" : ""}" data-period-filter>
      <span>披露期</span>
      <button class="period-trigger" type="button" data-period-toggle aria-haspopup="listbox" aria-expanded="${state.periodDropdownOpen ? "true" : "false"}">
        <strong>${escapeHtml(currentLabel)}</strong>
        ${icon("chevron-down")}
      </button>
      <div class="period-menu" data-period-menu role="listbox" ${state.periodDropdownOpen ? "" : "hidden"}>
        ${options.length ? options.map((option) => `
          <button
            class="${state.periodFilter === option.value ? "active" : ""}"
            type="button"
            role="option"
            aria-selected="${state.periodFilter === option.value ? "true" : "false"}"
            data-period-option="${escapeAttr(option.value)}"
          >
            <strong>${escapeHtml(option.label)}</strong>
            <span>${escapeHtml(option.meta)}</span>
          </button>
        `).join("") : `<div class="period-empty">暂无披露期</div>`}
      </div>
      <small>${escapeHtml(currentLabel)}${state.periodFilter === "latest" ? "" : ` · ${escapeHtml(selectedPeriodDate(filters))}`}</small>
    </div>
  `;
}

function selectedPeriodDate(filters = {}) {
  if (!state.periodFilter || state.periodFilter === "latest") return filters.periodLabel || "最新披露";
  const period = (filters.availablePeriods || []).find((item) => item.value === state.periodFilter);
  return period?.asOfDate || filters.periodLabel || state.periodFilter;
}

function setPage(page, options = {}) {
  if (!titleMap[page]) return;
  const changed = state.page !== page;
  state.periodDropdownOpen = false;
  state.stockTagFilterOpen = false;
  state.stockRangeFilterOpen = false;
  if (!changed && !options.force) {
    document.body.classList.remove("drawer-open");
    return;
  }
  state.page = page;
  if (page !== "fundProfile") state.fundProfileOpen = false;
  document.body.classList.remove("drawer-open");
  renderShell();
}

function schedulePageHydration(page) {
  window.clearTimeout(pageHydrationTimer);
  pageHydrationTimer = window.setTimeout(() => {
    if (state.page !== page) return;
    if (page === "stocks") {
      loadAllStockInsights();
    }
    if (page === "overview") {
      loadOverviewFundPerformances();
      hydrateVisibleManagerReturns();
    }
    if (page === "fundProfile") {
      loadSelectedFundProfile();
    }
    if (page === "funds" || page === "fundProfile") {
      loadSelectedFundPerformance();
    }
    if (page === "funds") {
      loadSelectedFundHoldingInsights();
    }
  }, 40);
}

function scheduleRenderForPage(page, delay = 140) {
  window.clearTimeout(pageRenderTimers.get(page));
  pageRenderTimers.set(page, window.setTimeout(() => {
    pageRenderTimers.delete(page);
    if (page === "stocks" && Date.now() - state.lastUserInteractionAt < 700) {
      scheduleRenderForPage(page, 720);
      return;
    }
    if (state.page === page) renderShell();
  }, delay));
}

function bindDrawerHover() {
  if (drawerHoverBound) return;
  drawerHoverBound = true;
  document.addEventListener("pointermove", (event) => {
    if (!document.querySelector(".app-shell")) {
      document.body.classList.remove("drawer-open");
      return;
    }
    if (state.periodDropdownOpen || state.stockTagFilterOpen || state.stockRangeFilterOpen) return;
    const isOpen = document.body.classList.contains("drawer-open");
    const shouldOpen = event.clientX <= 32 || (isOpen && event.clientX <= 268);
    document.body.classList.toggle("drawer-open", shouldOpen);
  });
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (state.periodDropdownOpen && !target?.closest("[data-period-filter]")) {
      setPeriodDropdownOpen(false);
    }
    if (state.stockTagFilterOpen && !target?.closest("[data-stock-tag-filter]")) {
      setStockTagFilterOpen(false);
    }
    if (state.stockRangeFilterOpen && !target?.closest("[data-stock-range-filter]")) {
      setStockRangeFilterOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      document.body.classList.remove("drawer-open");
      if (state.periodDropdownOpen) setPeriodDropdownOpen(false);
      if (state.stockTagFilterOpen) setStockTagFilterOpen(false);
      if (state.stockRangeFilterOpen) setStockRangeFilterOpen(false);
    }
  });
}

function renderPage() {
  if (state.page === "funds") return renderFundsPage();
  if (state.page === "fundProfile") return renderFundProfilePage();
  if (state.page === "changes") return renderChangesPage();
  if (state.page === "stocks") return renderStocksPage();
  if (state.page === "alerts") return renderAlertsPage();
  if (state.page === "users") return renderUsersPage();
  if (state.page === "sources") return renderSourcesPage();
  if (state.page === "settings") return renderSettingsPage();
  return renderOverview();
}

function renderOverview() {
  const { metrics, funds, allChanges, stockFocus } = state.dashboard;
  const selectedFund = funds.find((fund) => fund.code === state.selectedFund) || funds[0];
  const selectedFundChanges = selectedFund
    ? selectedFund.changes
      .filter((item) => item.action !== "unchanged")
      .sort((a, b) => Math.abs(b.weightChange) - Math.abs(a.weightChange))
      .slice(0, 10)
    : [];
  return `
    <div class="grid kpi-grid">
      ${kpi("当前披露基金", metrics.disclosedFunds, trackingPoolText(metrics))}
      ${kpi("跟踪基金总资金规模", formatYi(metrics.totalFundAum), "跟踪池基金资产规模合计")}
      ${kpi("活跃变动", metrics.activeChanges, "新增、加仓、减仓、退出合计")}
      ${kpi("新增持仓", metrics.newPositions, "最新披露期首次进入组合")}
      ${kpi("前十大持仓市值", formatMoneyWan(metrics.marketValue), `${metrics.disclosedFunds} 只基金 · ${metrics.holdings} 条前十大持仓`)}
    </div>
    <div class="grid two-col" style="margin-top:16px">
      <section class="table-panel">
        <div class="panel-header">
          <h2>跟踪池</h2>
          <button class="secondary-btn" type="button" data-page="funds">${icon("target")}查看基金</button>
        </div>
        ${renderFundsTable(funds, selectedFund?.code)}
      </section>
      <section class="panel">
        <div class="panel-header">
          <h2>权重变动 Top 10</h2>
          <span class="muted nowrap">${selectedFund ? `${selectedFund.code} ${escapeHtml(selectedFund.name)}` : "请选择基金"} · 百分比</span>
        </div>
        <div class="panel-body">${renderBarList(selectedFundChanges)}</div>
      </section>
    </div>
    <div class="grid two-col" style="margin-top:16px">
      <section class="table-panel">
        <div class="panel-header"><h2>最新持仓变动</h2><span class="muted">${formatDateTime(state.dashboard.providerStatus.lastRunAt)}</span></div>
        ${renderChangeTable(allChanges.filter((item) => item.action !== "unchanged").slice(0, 10), true)}
      </section>
      <section class="table-panel">
        <div class="panel-header">
          <h2>跨基金个股信号</h2>
          <button class="secondary-btn" type="button" data-page="stocks">${icon("stocks")}股票视角</button>
        </div>
        ${renderStockFocus(stockFocus.slice(0, 8))}
      </section>
    </div>
  `;
}

function trackingPoolText(metrics) {
  const total = Number(metrics.trackedFunds || 0);
  const disclosed = Number(metrics.disclosedFunds || 0);
  if (!total) return "当前账号暂无跟踪基金";
  if (disclosed === total) return `跟踪池总数 ${total} 只，已全部披露`;
  return `跟踪池总数 ${total} 只，${Math.max(0, total - disclosed)} 只当前期暂无数据`;
}

function renderFundsPage() {
  const funds = state.dashboard.funds;
  const selected = funds.find((fund) => fund.code === state.selectedFund) || funds[0];
  if (!selected) return `<div class="empty">还没有基金跟踪任务</div>`;
  const filteredChanges = filterChanges(selected.changes);
  return `
    <div class="grid two-col">
      <section class="panel">
        <div class="panel-header"><h2>基金列表</h2><span class="muted">${funds.length} 只</span></div>
        <div class="panel-body fund-selector">
          ${funds.map((fund) => `
            <div class="fund-row ${selected.code === fund.code ? "active" : ""}">
              <button type="button" class="fund-option" data-select-fund="${fund.code}">
                <span>
                  <strong>${fund.code} ${escapeHtml(fund.name)}</strong>
                  <span class="muted">${escapeHtml(fund.company)} · ${escapeHtml(fund.manager)} · ${escapeHtml(fund.type)}</span>
                </span>
                <span class="badge neutral">${fund.summary.active} 变动</span>
              </button>
              <button class="icon-btn danger" type="button" data-remove="${fund.code}" title="移除跟踪基金" aria-label="移除 ${fund.code}">${icon("trash")}</button>
            </div>
          `).join("")}
        </div>
      </section>
      <section class="panel">
        <div class="panel-header">
          <h2>${selected.code} ${escapeHtml(selected.name)}</h2>
          <div class="actions">
            <button class="secondary-btn compact" type="button" data-fund-profile="${selected.code}" title="基金档案">${icon("file")}档案</button>
            <button class="icon-btn" type="button" data-sync="${selected.code}" title="同步">${icon("refresh")}</button>
            <button class="icon-btn danger" type="button" data-remove="${selected.code}" title="移除">${icon("trash")}</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="stat-strip">
            ${stat("披露期", disclosurePeriodText(selected.latestSnapshot.period))}
            ${stat("披露日期", selected.latestSnapshot.asOfDate)}
            ${stat("新增", selected.summary.new)}
            ${stat("加仓", selected.summary.increase)}
            ${stat("减仓", selected.summary.decrease)}
          </div>
          ${renderFundPerformanceStrip(selected)}
          ${renderFundHoldingExposure(selected)}
        </div>
      </section>
    </div>
    <section class="table-panel" style="margin-top:16px">
      <div class="panel-header">
        <h2>持仓明细对比</h2>
        ${renderFilter()}
      </div>
      ${renderChangeTable(filteredChanges, false)}
    </section>
  `;
}

function renderFundProfilePage() {
  const funds = state.dashboard.funds;
  const selected = funds.find((fund) => fund.code === state.selectedFund) || funds[0];
  if (!selected) {
    return `
      <section class="panel">
        <div class="panel-header">
          <h2>基金档案</h2>
          <button class="secondary-btn compact" type="button" data-page="funds">${icon("target")}返回基金跟踪</button>
        </div>
        <div class="empty">还没有基金跟踪任务</div>
      </section>
    `;
  }
  state.selectedFund = selected.code;
  return `
    <div class="profile-page-toolbar">
      <div class="profile-page-title">
        <p class="eyebrow">FUND PROFILE</p>
        <h2>${selected.code} ${escapeHtml(selected.name)}</h2>
        <span class="muted">${escapeHtml(selected.company)} · ${escapeHtml(selected.manager)} · ${escapeHtml(selected.type)}</span>
      </div>
      <div class="actions">
        <button class="secondary-btn compact" type="button" data-page="funds">${icon("target")}返回基金跟踪</button>
        <button class="icon-btn" type="button" data-sync="${selected.code}" title="同步">${icon("refresh")}</button>
      </div>
    </div>
    ${renderFundPerformanceStrip(selected)}
    ${renderFundProfileSection(selected, { standalone: true })}
  `;
}

function renderFundHoldingExposure(fund) {
  const holdings = fund.changes
    .filter((change) => change.currentWeight > 0)
    .sort((a, b) => a.rank - b.rank || b.currentWeight - a.currentWeight);
  if (!holdings.length) {
    return `<div class="fund-holding-card"><div class="empty compact">暂无披露持仓股票</div></div>`;
  }

  return `
    <div class="fund-holding-card">
      <div class="detail-title">
        <strong>重仓股票</strong>
        <span class="muted nowrap">更新于 ${fund.latestSnapshot.asOfDate} · ${holdings.length} 只</span>
      </div>
      <div class="fund-holding-table">
        <div class="fund-holding-head">
          <span>股票简称</span>
          <span>涨跌幅</span>
          <span>持仓占比</span>
          <span>较上季度变化</span>
        </div>
        ${holdings.map((change) => renderFundHoldingRow(fund, change)).join("")}
      </div>
    </div>
  `;
}

function renderFundHoldingRow(fund, change) {
  const insight = state.stockInsights[stockInsightKey(fundHoldingInsightItem(fund, change))];
  const todayChange = fundHoldingTodayChange(insight);
  const tone = todayChange > 0 ? "up" : todayChange < 0 ? "down" : "flat";
  return `
    <div class="fund-holding-row ${tone}">
      <div class="fund-holding-stock">
        <strong>${escapeHtml(change.stockName)}</strong>
        <span>${change.stockCode}</span>
      </div>
      <strong class="${trendClass(todayChange)}">${insight?.loading ? "同步中" : formatNullablePercent(todayChange)}</strong>
      <strong>${formatPercent(change.currentWeight)}</strong>
      ${renderQuarterWeightChange(change)}
    </div>
  `;
}

function renderQuarterWeightChange(change) {
  if (change.action === "new" || (change.previousWeight === 0 && change.currentWeight > 0)) {
    return `<strong class="fund-quarter-change new">新增</strong>`;
  }
  if (change.weightChange > 0) {
    return `<strong class="fund-quarter-change up">↑ ${signed(change.weightChange)}%</strong>`;
  }
  if (change.weightChange < 0) {
    return `<strong class="fund-quarter-change down">↓ ${signed(change.weightChange)}%</strong>`;
  }
  return `<strong class="fund-quarter-change flat">持平</strong>`;
}

function fundHoldingTodayChange(insight) {
  const quoteChange = insight?.fundamentals?.changePct;
  if (quoteChange !== null && quoteChange !== undefined && Number.isFinite(Number(quoteChange))) {
    return Number(quoteChange);
  }
  const dayReturn = insight?.returns?.day1;
  return Number.isFinite(Number(dayReturn)) ? Number(dayReturn) : null;
}

function renderFundPerformanceStrip(fund) {
  const performance = state.fundPerformances[fund.code];
  const returns = performance?.returns || {};
  return `
    <div class="fund-return-block">
      <div class="detail-title">
        <strong>净值涨幅</strong>
        <span class="muted nowrap">${performance?.latestDate || "加载中"}</span>
      </div>
      <div class="fund-return-grid">
        ${fundReturnItem("近一日", returns.day1)}
        ${fundReturnItem("近三天", returns.day3)}
        ${fundReturnItem("近七天", returns.day7)}
        ${fundReturnItem("近三十天", returns.day30)}
        ${fundReturnItem("近一季度", returns.quarter)}
        ${fundReturnItem("近一年", returns.year)}
      </div>
    </div>
  `;
}

function fundReturnItem(label, value) {
  const className = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return `
    <div class="fund-return-item ${className}">
      <span>${escapeHtml(label)}</span>
      <strong>${formatNullablePercent(value)}</strong>
    </div>
  `;
}

function renderFundProfileSection(fund, options = {}) {
  const standalone = Boolean(options.standalone);
  const profile = state.fundProfiles[fund.code];
  const sectionClass = standalone ? "panel fund-profile standalone" : "panel fund-profile";
  const sectionStyle = standalone ? "" : ` style="margin-top:16px"`;
  if (!profile || profile.loading) {
    return `
      <section class="${sectionClass}"${sectionStyle}>
        <div class="panel-header">
          <h2>${standalone ? `${fund.code} ${escapeHtml(fund.name)}` : "基金档案"}</h2>
          <span class="muted nowrap">${fund.code}</span>
        </div>
        <div class="panel-body"><div class="insight-loading">基金档案和经理数据加载中</div></div>
      </section>
    `;
  }

  const basic = profile.basic || {};
  const managers = profile.managers || [];
  const currentTeam = profile.managerChanges?.find((item) => item.endDate === "至今") || profile.managerChanges?.[0];
  return `
    <section class="${sectionClass}"${sectionStyle}>
      <div class="panel-header">
        <h2>${standalone ? `${fund.code} ${escapeHtml(fund.name)}` : "基金档案"}</h2>
        <div class="actions">
          <span class="muted nowrap">${profile.source === "catalog-fallback" ? "目录兜底" : "天天基金 F10"}</span>
          ${standalone ? "" : `<button class="icon-btn" type="button" data-fund-profile-close title="收起档案">${icon("swap")}</button>`}
        </div>
      </div>
      <div class="panel-body">
        ${profile.error ? `<div class="notice">${escapeHtml(profile.error)}</div>` : ""}
        <div class="profile-hero">
          <div>
            <p class="eyebrow">${escapeHtml(basic.type || fund.type || "基金")}</p>
            <h3>${escapeHtml(basic.fullName || fund.name)}</h3>
            <div class="profile-tags">
              <span class="stock-tag neutral">${escapeHtml(fund.code)}</span>
              <span class="stock-tag neutral">${escapeHtml(basic.company || fund.company)}</span>
              <span class="stock-tag neutral">${escapeHtml((basic.managers || []).join("、") || fund.manager)}</span>
            </div>
          </div>
          <div class="profile-kpis">
            ${profileKpi("资产规模", formatYi(basic.aum), basic.aumDate ? `截至 ${basic.aumDate}` : "最新披露")}
            ${profileKpi("成立日期", basic.inceptionDate || "-", fundAgeText(basic.inceptionDate))}
            ${profileKpi("基金经理", managers.length || (basic.managers || []).length || "-", currentTeam?.tenure || "现任团队")}
            ${profileKpi("任职回报", formatNullablePercent(currentTeam?.returnPct), currentTeam?.startDate ? `始于 ${currentTeam.startDate}` : "现任区间")}
          </div>
        </div>

        <div class="profile-grid">
          ${profileInfoGroup("基本信息", [
            ["基金简称", basic.shortName || fund.name],
            ["基金类型", basic.type || fund.type],
            ["发行日期", basic.issueDate || "-"],
            ["成立规模", basic.inceptionScale ? `${basic.inceptionScale} 亿份` : "-"],
            ["份额规模", basic.shareScale ? `${basic.shareScale} 亿份` : "-"],
            ["基金托管人", basic.custodian || "-"]
          ])}
          ${profileInfoGroup("费率与基准", [
            ["管理费率", basic.fees?.management || "-"],
            ["托管费率", basic.fees?.custody || "-"],
            ["销售服务费", basic.fees?.salesService || "-"],
            ["申购费率", compactFeeText(basic.fees?.purchase)],
            ["赎回费率", compactFeeText(basic.fees?.redemption)],
            ["业绩比较基准", basic.benchmark || "-"]
          ])}
        </div>

        ${renderStrategySummary(profile.strategy || {})}
        ${renderManagerProfiles(managers)}
        ${renderManagerChangeTable(profile.managerChanges || [])}
      </div>
    </section>
  `;
}

function profileKpi(label, value, hint) {
  return `
    <div class="profile-kpi">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value ?? "-")}</strong>
      <small>${escapeHtml(hint || "")}</small>
    </div>
  `;
}

function profileInfoGroup(title, rows) {
  return `
    <div class="profile-group">
      <h3>${escapeHtml(title)}</h3>
      <dl>
        ${rows.map(([label, value]) => `
          <div>
            <dt>${escapeHtml(label)}</dt>
            <dd>${escapeHtml(value || "-")}</dd>
          </div>
        `).join("")}
      </dl>
    </div>
  `;
}

function renderStrategySummary(strategy) {
  const rows = [
    ["投资目标", strategy.objective],
    ["投资范围", strategy.scope],
    ["风险收益特征", strategy.riskReturn]
  ].filter(([, value]) => value);
  if (!rows.length) return "";
  return `
    <div class="profile-section">
      <div class="detail-title"><strong>投资画像</strong><span class="muted">基金合同口径</span></div>
      <div class="strategy-list">
        ${rows.map(([label, value]) => `
          <div>
            <span>${escapeHtml(label)}</span>
            <p>${escapeHtml(shortText(value, 180))}</p>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

function renderManagerProfiles(managers) {
  if (!managers.length) return "";
  return `
    <div class="profile-section">
      <div class="detail-title"><strong>基金经理</strong><span class="muted">${managers.length} 位现任</span></div>
      <div class="manager-list">
        ${managers.map((manager) => `
          <article class="manager-card">
            <div class="manager-head">
              <span class="manager-avatar">${manager.avatar ? `<img src="${escapeAttr(manager.avatar)}" alt="">` : escapeHtml(manager.name.slice(0, 1))}</span>
              <div>
                <h3>${escapeHtml(manager.name)}</h3>
                <p class="muted">${manager.startDate ? `本基金上任 ${manager.startDate}` : "上任日期待披露"}</p>
              </div>
            </div>
            <div class="manager-stats">
              ${profileKpi("在管基金", manager.stats?.currentFunds ?? "-", "当前")}
              ${profileKpi("历任基金", manager.stats?.totalFunds ?? "-", "累计")}
              ${profileKpi("本基金回报", formatNullablePercent(manager.stats?.currentFundReturnPct), manager.stats?.currentFundPeerRank ? `排名 ${manager.stats.currentFundPeerRank}` : "任职期")}
              ${profileKpi("最佳任职", formatNullablePercent(manager.stats?.bestReturnPct), "历史区间")}
            </div>
            ${manager.bio ? `<p class="manager-bio">${escapeHtml(shortText(manager.bio, 170))}</p>` : ""}
            ${renderManagerOfficeMini(manager.officeFunds || [])}
          </article>
        `).join("")}
      </div>
    </div>
  `;
}

function renderManagerOfficeMini(rows) {
  if (!rows.length) return "";
  return `
    <div class="manager-office">
      ${rows.slice(0, 4).map((row) => `
        <div>
          <span class="truncate">${escapeHtml(row.name)}</span>
          <strong class="${row.returnPct >= 0 ? "up-text" : "down-text"}">${formatNullablePercent(row.returnPct)}</strong>
          <small class="muted">${escapeHtml(row.tenure || "-")}</small>
        </div>
      `).join("")}
    </div>
  `;
}

function renderManagerChangeTable(changes) {
  if (!changes.length) return "";
  return `
    <div class="profile-section">
      <div class="detail-title"><strong>经理变动</strong><span class="muted">${changes.length} 段任职</span></div>
      <table class="compact-table manager-change-table">
        <thead><tr><th>起始期</th><th>截止期</th><th>基金经理</th><th>任职期间</th><th>任职回报</th></tr></thead>
        <tbody>
          ${changes.slice(0, 6).map((item) => `
            <tr>
              <td class="nowrap">${escapeHtml(item.startDate)}</td>
              <td class="nowrap">${escapeHtml(item.endDate)}</td>
              <td>${escapeHtml((item.managers || []).map((manager) => manager.name).join("、"))}</td>
              <td class="nowrap">${escapeHtml(item.tenure || "-")}</td>
              <td class="${item.returnPct >= 0 ? "up-text" : "down-text"} nowrap">${formatNullablePercent(item.returnPct)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderChangesPage() {
  const changes = filterChanges(state.dashboard.allChanges);
  return `
    <section class="table-panel">
      <div class="panel-header">
        <h2>全部基金持仓变动</h2>
        ${renderFilter()}
      </div>
      ${renderChangeTable(changes, true)}
    </section>
  `;
}

function renderStocksPage() {
  const allItems = buildStockLensItems();
  const summary = summarizeStockLens(allItems);
  const hasFilters = hasActiveStockLensFilters();
  let items = filterStockLensItems(allItems);
  if (!items.length && !hasFilters) items = allItems;
  const selected = items.find((item) => item.stockCode === state.selectedStock) || items[0];
  if (!selected) return renderStocksEmptyPage(allItems, summary);
  state.selectedStock = selected.stockCode;
  const details = state.stockActionFilter === "all"
    ? selected.details
    : selected.details.filter((item) => item.action === state.stockActionFilter);
  const insight = state.stockInsights[stockInsightKey(selected)];

  return `
    <div class="stock-summary-grid">
      ${stockSummaryCard("new", "新增", summary.new)}
      ${stockSummaryCard("increase", "增持", summary.increase)}
      ${stockSummaryCard("decrease", "减持", summary.decrease)}
      ${stockSummaryCard("exit", "退出", summary.exit)}
    </div>
    <div class="stock-layout" style="margin-top:16px">
      <section class="table-panel stock-lens-panel">
        <div class="panel-header">
          <div>
            <h2>个股聚合</h2>
            <span class="muted">${items.length} / ${allItems.length} 只股票 · ${stockInsightStatusText(allItems)}</span>
          </div>
          <div class="stock-lens-tools">
            ${renderStockTagFilter(allItems)}
            ${renderStockRangeFilter()}
            ${scrollControlButtons("stock-list")}
          </div>
        </div>
        <div class="stock-lens-scroll" data-scroll-region="stock-list">
          <table class="stock-lens-table">
            <thead>
              <tr>
                ${sortableHeader("stockName", "股票", "width:36%")}
                ${sortableHeader("holdingFunds", "持有基金", "width:7%")}
                ${sortableHeader("new", "新增", "width:6.5%")}
                ${sortableHeader("increase", "增持", "width:6.5%")}
                ${sortableHeader("decrease", "减持", "width:6.5%")}
                ${sortableHeader("exit", "退出", "width:6.5%")}
                ${sortableHeader("currentMarketValue", "本期金额", "width:10.5%")}
                ${sortableHeader("netMarketValueChange", "资金变化", "width:10.5%")}
                ${sortableHeader("netWeightChange", "仓位", "width:10%")}
              </tr>
            </thead>
            <tbody>
              ${items.map((item) => renderStockLensRow(item, selected.stockCode, state.stockInsights[stockInsightKey(item)])).join("")}
            </tbody>
          </table>
        </div>
      </section>
      <section class="panel stock-detail">
        <div class="panel-header">
          <div>
            <h2>${escapeHtml(selected.stockName)}</h2>
            <div class="stock-tags">
              ${renderOwnershipTags(selected, insight, { showDetail: false })}
              ${renderStockContextTags(selected, insight, { conceptLimit: 4 })}
              ${renderOwnershipDetailTag(selected, insight)}
              ${renderDisclosureBacktestTag(selected, insight)}
            </div>
          </div>
          <div class="stock-detail-header-actions">
            <span class="muted nowrap">${selected.stockCode} · ${escapeHtml(selected.market)}</span>
            ${scrollControlButtons("stock-detail")}
          </div>
        </div>
        <div class="panel-body" data-scroll-region="stock-detail">
          ${renderStockMarketInsight(insight)}
          <div class="stock-counts">
            ${stockMetricButton(selected, "all", "全部", selected.active)}
            ${stockMetricButton(selected, "new", "新增", selected.counts.new)}
            ${stockMetricButton(selected, "increase", "增持", selected.counts.increase)}
            ${stockMetricButton(selected, "decrease", "减持", selected.counts.decrease)}
            ${stockMetricButton(selected, "exit", "退出", selected.counts.exit)}
          </div>
          <div class="detail-title">
            <strong>${escapeHtml(actionTitle(state.stockActionFilter))}</strong>
            <span class="muted">${details.length} 只基金</span>
          </div>
          ${renderStockDetailTable(details, insight)}
        </div>
      </section>
    </div>
  `;
}

function renderStocksEmptyPage(allItems, summary) {
  const hasFilters = hasActiveStockLensFilters();
  return `
    <div class="stock-summary-grid">
      ${stockSummaryCard("new", "新增", summary.new)}
      ${stockSummaryCard("increase", "增持", summary.increase)}
      ${stockSummaryCard("decrease", "减持", summary.decrease)}
      ${stockSummaryCard("exit", "退出", summary.exit)}
    </div>
    <div class="stock-layout" style="margin-top:16px">
      <section class="table-panel stock-lens-panel">
        <div class="panel-header">
          <div>
            <h2>个股聚合</h2>
            <span class="muted">0 / ${allItems.length} 只股票 · ${hasFilters ? "筛选无匹配结果" : "暂无股票维度持仓变动"}</span>
          </div>
          <div class="stock-lens-tools">
            ${renderStockTagFilter(allItems)}
            ${renderStockRangeFilter()}
            ${scrollControlButtons("stock-list")}
          </div>
        </div>
        <div class="stock-lens-scroll" data-scroll-region="stock-list">
          <div class="empty">${hasFilters ? "没有符合当前筛选条件的股票" : "暂无股票维度持仓变动"}</div>
        </div>
      </section>
      <section class="panel stock-detail">
        <div class="panel-header"><h2>个股详情</h2></div>
        <div class="panel-body"><div class="empty">请选择或调整筛选条件</div></div>
      </section>
    </div>
  `;
}

function renderStockTagFilter(items) {
  const activeCount = activeStockTagFilterCount();
  const options = buildStockTagFilterOptions(items);
  return `
    <div class="stock-tag-filter ${state.stockTagFilterOpen ? "open" : ""}" data-stock-tag-filter>
      <button class="secondary-btn compact stock-tag-trigger ${activeCount ? "active" : ""}" type="button" data-stock-tag-toggle aria-haspopup="dialog" aria-expanded="${state.stockTagFilterOpen ? "true" : "false"}">
        ${icon("tag")}
        <span>标签筛选</span>
        ${activeCount ? `<strong>${activeCount}</strong>` : ""}
      </button>
      <div class="stock-tag-menu" data-stock-tag-menu ${state.stockTagFilterOpen ? "" : "hidden"}>
        <div class="stock-tag-filter-head">
          <strong>按标签筛选</strong>
          <span class="muted">国资、行业、概念</span>
        </div>
        <div class="stock-tag-filter-sections">
          ${stockTagFilterGroups.map(([key, label]) => renderStockTagFilterGroup(key, label, options[key] || [])).join("")}
        </div>
        <div class="stock-range-actions">
          <button class="text-btn" type="button" data-stock-tag-clear>清空</button>
          <button class="primary-btn" type="button" data-stock-tag-apply>应用</button>
        </div>
      </div>
    </div>
  `;
}

function renderStockTagFilterGroup(key, label, options) {
  const filters = state.stockTagFilterOpen ? state.stockTagDraftFilters : state.stockTagFilters;
  const selected = new Set(filters[key] || []);
  const mergedOptions = withSelectedTagOptions(options, selected);
  return `
    <section class="stock-tag-filter-section">
      <header>
        <strong>${escapeHtml(label)}</strong>
        <span>${selected.size ? `${selected.size} 已选` : `${mergedOptions.length} 项`}</span>
      </header>
      <div class="stock-tag-options">
        ${mergedOptions.length ? mergedOptions.map((option) => `
          <label class="stock-tag-option ${selected.has(option.value) ? "checked" : ""}">
            <input type="checkbox" data-stock-tag-option="${escapeAttr(key)}" value="${escapeAttr(option.value)}" ${selected.has(option.value) ? "checked" : ""} />
            <span>${escapeHtml(option.label)}</span>
            <small>${option.count}</small>
          </label>
        `).join("") : `<div class="stock-tag-empty">暂无标签</div>`}
      </div>
    </section>
  `;
}

function withSelectedTagOptions(options, selected) {
  const byValue = new Map(options.map((option) => [option.value, option]));
  for (const value of selected) {
    if (!byValue.has(value)) byValue.set(value, { value, label: value, count: 0 });
  }
  return [...byValue.values()];
}

function renderStockRangeFilter() {
  const activeCount = activeStockRangeFilterCount();
  return `
    <div class="stock-range-filter ${state.stockRangeFilterOpen ? "open" : ""}" data-stock-range-filter>
      <button class="secondary-btn compact stock-range-trigger ${activeCount ? "active" : ""}" type="button" data-stock-range-toggle aria-haspopup="dialog" aria-expanded="${state.stockRangeFilterOpen ? "true" : "false"}">
        ${icon("filter")}
        <span>范围筛选</span>
        ${activeCount ? `<strong>${activeCount}</strong>` : ""}
      </button>
      <div class="stock-range-menu" data-stock-range-menu ${state.stockRangeFilterOpen ? "" : "hidden"}>
        <div class="stock-range-head">
          <strong>指标范围筛选</strong>
          <span class="muted">数量与涨跌幅</span>
        </div>
        <div class="stock-range-rows">
          ${stockRangeFilterActions.map(([key, label]) => renderStockRangeFilterRow(key, label)).join("")}
          ${renderStockReturnDirectionFilter()}
        </div>
        <div class="stock-range-actions">
          <button class="text-btn" type="button" data-stock-range-clear>清空</button>
          <button class="primary-btn" type="button" data-stock-range-apply>应用</button>
        </div>
      </div>
    </div>
  `;
}

function renderStockRangeFilterRow(key, label) {
  const filters = state.stockRangeFilterOpen ? state.stockRangeDraftFilters : state.stockRangeFilters;
  const filter = filters[key] || { operator: "", value: "" };
  return `
    <label class="stock-range-row">
      <span>${escapeHtml(label)}</span>
      <select data-stock-range-operator="${key}" aria-label="${escapeAttr(label)}运算符">
        ${stockRangeOperators.map(([value, text]) => `<option value="${value}" ${filter.operator === value ? "selected" : ""}>${escapeHtml(text)}</option>`).join("")}
      </select>
      <input data-stock-range-value="${key}" type="number" min="0" step="1" inputmode="numeric" value="${escapeAttr(filter.value)}" placeholder="数量" aria-label="${escapeAttr(label)}数量" />
    </label>
  `;
}

function renderStockReturnDirectionFilter() {
  const filters = state.stockRangeFilterOpen ? state.stockRangeDraftFilters : state.stockRangeFilters;
  const value = filters.returnDirection || "";
  return `
    <label class="stock-range-row stock-range-row-direction">
      <span>涨跌幅</span>
      <select data-stock-return-direction aria-label="披露后涨跌幅">
        ${stockReturnDirectionOptions.map(([optionValue, text]) => `<option value="${optionValue}" ${value === optionValue ? "selected" : ""}>${escapeHtml(text)}</option>`).join("")}
      </select>
      <span class="stock-range-hint">披露后</span>
    </label>
  `;
}

function renderAlertsPage() {
  return `
    <section class="table-panel">
      <div class="panel-header"><h2>告警列表</h2><span class="muted">${state.dashboard.alerts.length} 条</span></div>
      <table>
        <thead><tr><th style="width:100px">级别</th><th>标题</th><th>内容</th><th style="width:180px">时间</th></tr></thead>
        <tbody>
          ${state.dashboard.alerts.map((alert) => `
            <tr>
              <td><span class="badge ${alert.level}">${levelText(alert.level)}</span></td>
              <td class="strong">${escapeHtml(alert.title)}</td>
              <td>${escapeHtml(alert.body)}</td>
              <td class="muted nowrap">${formatDateTime(alert.createdAt)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </section>
  `;
}

function renderUsersPage() {
  const canManage = ["owner", "admin"].includes(state.user.role);
  return `
    <div class="grid two-col">
      <section class="table-panel">
        <div class="panel-header"><h2>成员</h2><span class="muted">${state.dashboard.users.length} 人</span></div>
        <table>
          <thead><tr><th>姓名</th><th>邮箱</th><th style="width:120px">角色</th><th style="width:120px">状态</th></tr></thead>
          <tbody>
            ${state.dashboard.users.map((user) => `
              <tr>
                <td class="strong">${escapeHtml(user.name)}</td>
                <td>${escapeHtml(user.email)}</td>
                <td><span class="badge neutral">${escapeHtml(user.role)}</span></td>
                <td>${escapeHtml(user.status)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </section>
      <section class="panel">
        <div class="panel-header"><h2>邀请成员</h2><span class="muted">${canManage ? "可用" : "只读"}</span></div>
        <div class="panel-body">
          <form id="inviteForm" class="grid">
            <label class="field"><span>邮箱</span><input name="email" type="email" placeholder="analyst@example.com" ${canManage ? "" : "disabled"} /></label>
            <label class="field"><span>角色</span>
              <select name="role" ${canManage ? "" : "disabled"}>
                <option value="viewer">Viewer</option>
                <option value="analyst">Analyst</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label class="field"><span>团队</span><input name="team" value="基金跟踪组" ${canManage ? "" : "disabled"} /></label>
            <button class="primary-btn" type="submit" ${canManage ? "" : "disabled"}>${icon("plus")}发送邀请</button>
          </form>
        </div>
      </section>
    </div>
    <section class="panel" style="margin-top:16px">
      <div class="panel-header"><h2>权限矩阵</h2><span class="muted">RBAC</span></div>
      <div class="panel-body">
        <div class="matrix">
          <div class="head">能力</div><div class="head">Owner</div><div class="head">Admin</div><div class="head">Analyst</div><div class="head">Viewer</div>
          ${matrixRow("查看看板", true, true, true, true)}
          ${matrixRow("添加基金", true, true, true, false)}
          ${matrixRow("同步数据", true, true, true, false)}
          ${matrixRow("用户管理", true, true, false, false)}
          ${matrixRow("部署设置", true, true, false, false)}
        </div>
      </div>
    </section>
  `;
}

function renderSourcesPage() {
  const status = state.dashboard.providerStatus;
  const autoSync = status.autoSync || {};
  const discovery = status.fundDiscovery || {};
  const database = status.database || {};
  const archive = status.quarterlyArchive || {};
  const archiveRun = archive.latestRun || {};
  const archiveProgress = archive.progress || {};
  const archiveTotal = archiveRun.totalFunds ?? archiveProgress.tracked ?? 0;
  const archiveDone = archiveProgress.success ?? archiveRun.syncedFunds ?? 0;
  const archivePeriod = archive.period || archiveRun.period || "最新披露";
  return `
    <div class="grid kpi-grid">
      ${kpi("当前 Provider", status.mode, status.active)}
      ${kpi("健康状态", status.health, "真实接口可访问")}
      ${kpi("最近同步", formatDateTime(status.lastRunAt), "披露快照解析")}
      ${kpi("下次任务", formatDateTime(status.nextRunAt), autoSync.enabled === false ? "自动同步已关闭" : "披露窗口自动检查")}
      ${kpi("预期披露日", autoSync.expectedDisclosureAsOfDate || "-", `${autoSync.expectedDisclosurePeriod ? `${disclosurePeriodText(autoSync.expectedDisclosurePeriod)} · ` : ""}${autoSync.disclosureWatchWindow ? "处于披露观察窗口" : "等待下一披露窗口"}`)}
      ${kpi("待自动同步", autoSync.dueCount ?? 0, `${autoSync.checkedCount ?? 0} 只基金已纳入检查`)}
      ${kpi("上次自动任务", formatDateTime(autoSync.lastRunAt || autoSync.lastCheckedAt), `成功 ${autoSync.lastSynced ?? 0}，失败 ${autoSync.lastFailed ?? 0}`)}
      ${kpi("主动选基", discovery.enabled === false ? "关闭" : `${discovery.lastAdded ?? 0} 只`, discovery.enabled === false ? "规则未启用" : `${discovery.candidateCount ?? 0} 个候选`)}
      ${kpi("数据库入库", database.enabled ? "已配置" : "待配置", database.enabled ? `${database.provider} · ${database.schema}` : "配置 DATABASE_URL 后自动写入")}
      ${kpi("季度全量归档", archive.enabled ? `${archiveDone}/${archiveTotal || "-"}` : "待配置", archive.enabled ? `${disclosurePeriodText(archivePeriod)} · 失败 ${archiveProgress.failed ?? archiveRun.failedFunds ?? 0}` : "配置 DATABASE_URL 后可执行")}
    </div>
    <section class="panel" style="margin-top:16px">
      <div class="panel-header">
        <h2>数据链路</h2>
        <div class="actions">
          <button class="secondary-btn" type="button" data-database-sync>${icon("database")}同步入库</button>
          <button class="secondary-btn" type="button" data-quarterly-archive-run>${icon("archive")}季度归档</button>
          <button class="secondary-btn" type="button" data-sync-all>${icon("refresh")}同步全部</button>
        </div>
      </div>
      <div class="panel-body">
        <div class="pipeline">
          ${pipelineStep("1. 基金目录", "基金代码、公司、经理、产品类型")}
          ${pipelineStep("2. 披露抓取", "季报、半年报、年报持仓快照")}
          ${pipelineStep("3. 标准化", "股票代码、权重、市值、份额")}
          ${pipelineStep("4. 变动分析", "新增、加仓、减仓、退出")}
        </div>
        ${status.lastError ? `<p class="error">${escapeHtml(status.lastError)}</p>` : ""}
        <div class="env-list" style="margin-top:12px">
          ${(status.sourceUrls || []).slice(0, 3).map((url) => envItem("SOURCE", url)).join("")}
        </div>
      </div>
    </section>
    <section class="table-panel" style="margin-top:16px">
      <div class="panel-header"><h2>已跟踪基金目录</h2><span class="muted">Live Provider</span></div>
      ${renderCatalog()}
    </section>
  `;
}

function renderSettingsPage() {
  const settings = state.dashboard.settings;
  const discovery = state.dashboard.providerStatus.fundDiscovery || {};
  const selectedDiscoverySectors = Array.isArray(settings.fundDiscoverySectors) ? settings.fundDiscoverySectors : [];
  const selectedDiscoveryIndustries = Array.isArray(settings.fundDiscoveryIndustries) ? settings.fundDiscoveryIndustries : [];
  const selectedDiscoveryConcepts = Array.isArray(settings.fundDiscoveryConcepts) ? settings.fundDiscoveryConcepts : [];
  const canManageSystem = ["owner", "admin"].includes(state.user.role);
  const canConfigureDiscovery = canManageSystem || state.user.role === "analyst";
  const settingsStatus = canManageSystem ? "全部可编辑" : canConfigureDiscovery ? "主动选基可编辑" : "只读";
  return `
    <div class="grid settings-grid">
      <section class="panel">
        <div class="panel-header"><h2>系统设置</h2><span class="muted">${settingsStatus}</span></div>
        <div class="panel-body">
          <form id="settingsForm" class="grid">
            <label class="field"><span>组织名称</span><input name="organizationName" value="${escapeAttr(settings.organizationName)}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>保留季度数</span><input name="retentionQuarters" type="number" min="2" max="40" value="${settings.retentionQuarters}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>告警阈值</span><input name="alertThreshold" type="number" step="0.1" min="0" value="${settings.alertThreshold}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>自动同步</span>
              <select name="autoSyncEnabled" ${canManageSystem ? "" : "disabled"}>
                <option value="true" ${settings.autoSyncEnabled !== false ? "selected" : ""}>开启</option>
                <option value="false" ${settings.autoSyncEnabled === false ? "selected" : ""}>关闭</option>
              </select>
            </label>
            <label class="field"><span>检查间隔（分钟）</span><input name="autoSyncIntervalMinutes" type="number" min="30" value="${settings.autoSyncIntervalMinutes || 360}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>披露窗口重查（小时）</span><input name="autoSyncStaleHours" type="number" min="1" value="${settings.autoSyncStaleHours || 24}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>单次同步上限</span><input name="autoSyncMaxFundsPerRun" type="number" min="1" value="${settings.autoSyncMaxFundsPerRun || 12}" ${canManageSystem ? "" : "disabled"} /></label>
            <label class="field"><span>云区域</span>
              <select name="cloudRegion" ${canManageSystem ? "" : "disabled"}>
                ${["cn-east", "cn-north", "ap-southeast", "us-west"].map((region) => `<option value="${region}" ${settings.cloudRegion === region ? "selected" : ""}>${region}</option>`).join("")}
              </select>
            </label>
            <div class="form-section">
              <div class="section-title">
                <strong>季度全量归档</strong>
                <span class="muted">天天基金全市场目录</span>
              </div>
              <label class="field"><span>自动归档</span>
                <select name="quarterlyArchiveEnabled" ${canManageSystem ? "" : "disabled"}>
                  <option value="true" ${settings.quarterlyArchiveEnabled === true ? "selected" : ""}>开启</option>
                  <option value="false" ${settings.quarterlyArchiveEnabled !== true ? "selected" : ""}>关闭</option>
                </select>
              </label>
              <label class="field"><span>单次归档上限</span><input name="quarterlyArchiveMaxFundsPerRun" type="number" min="1" max="1000" value="${settings.quarterlyArchiveMaxFundsPerRun || 50}" ${canManageSystem ? "" : "disabled"} /></label>
              <label class="field"><span>持仓行数</span><input name="quarterlyArchiveTopline" type="number" min="10" max="100" value="${settings.quarterlyArchiveTopline || 10}" ${canManageSystem ? "" : "disabled"} /></label>
              <label class="field"><span>请求间隔（毫秒）</span><input name="quarterlyArchiveRetryDelayMs" type="number" min="0" step="100" value="${settings.quarterlyArchiveRetryDelayMs || 0}" ${canManageSystem ? "" : "disabled"} /></label>
              <div class="notice soft">
                仅写入 PostgreSQL 归档表，不写入本地 JSON；生产建议由单独 scheduler/worker 分批执行。
              </div>
            </div>
            <div class="form-section">
              <div class="section-title">
                <strong>主动选基</strong>
                <button class="secondary-btn compact" type="button" data-fund-discovery-run ${canConfigureDiscovery ? "" : "disabled"}>${icon("sparkles")}立即执行</button>
              </div>
              <label class="field"><span>自动跟踪</span>
                <select name="fundDiscoveryEnabled" ${canConfigureDiscovery ? "" : "disabled"}>
                  <option value="true" ${settings.fundDiscoveryEnabled === true ? "selected" : ""}>开启</option>
                  <option value="false" ${settings.fundDiscoveryEnabled !== true ? "selected" : ""}>关闭</option>
                </select>
              </label>
              <label class="field"><span>涨幅周期</span>
                <select name="fundDiscoveryReturnPeriod" ${canConfigureDiscovery ? "" : "disabled"}>
                  ${fundDiscoveryPeriods.map(([key, label]) => `<option value="${key}" ${(settings.fundDiscoveryReturnPeriod || "year") === key ? "selected" : ""}>${label}</option>`).join("")}
                </select>
              </label>
              <label class="field"><span>涨幅阈值（%）</span><input name="fundDiscoveryMinReturnPct" type="number" step="1" value="${settings.fundDiscoveryMinReturnPct ?? 300}" ${canConfigureDiscovery ? "" : "disabled"} /></label>
              <label class="field"><span>单次加入上限</span><input name="fundDiscoveryMaxFundsPerRun" type="number" min="1" max="50" value="${settings.fundDiscoveryMaxFundsPerRun || 5}" ${canConfigureDiscovery ? "" : "disabled"} /></label>
              <label class="field"><span>候选池扫描量</span><input name="fundDiscoveryMaxRankRecords" type="number" min="50" max="1000" value="${settings.fundDiscoveryMaxRankRecords || 300}" ${canConfigureDiscovery ? "" : "disabled"} /></label>
              <div class="discovery-taxonomy">
                ${renderDiscoveryOptionGroup("板块", "fundDiscoverySectors", fundDiscoverySectors, selectedDiscoverySectors, canConfigureDiscovery)}
                ${renderDiscoveryOptionGroup("行业", "fundDiscoveryIndustries", fundDiscoveryIndustries, selectedDiscoveryIndustries, canConfigureDiscovery)}
                ${renderDiscoveryOptionGroup("概念", "fundDiscoveryConcepts", fundDiscoveryConcepts, selectedDiscoveryConcepts, canConfigureDiscovery)}
              </div>
              <div class="notice soft">
                最近执行：${formatDateTime(discovery.lastRunAt || discovery.lastCheckedAt)} · 候选 ${discovery.candidateCount ?? 0} · 新增 ${discovery.lastAdded ?? 0} · 失败 ${discovery.lastFailed ?? 0}
              </div>
            </div>
            <button class="primary-btn" type="submit" ${canManageSystem || canConfigureDiscovery ? "" : "disabled"}>${icon("save")}保存设置</button>
          </form>
        </div>
      </section>
      <section class="panel">
        <div class="panel-header"><h2>云端环境变量</h2><span class="muted">Production</span></div>
        <div class="panel-body">
          <div class="env-list">
            ${envItem("PORT", "4173")}
            ${envItem("FUND_TRACKER_DATA", "/data/store.json")}
            ${envItem("PROVIDER_MODE", "eastmoney | disclosure")}
            ${envItem("SESSION_SECRET", "required in production")}
            ${envItem("SESSION_TTL_SECONDS", "86400")}
            ${envItem("COOKIE_SECURE", "true in production")}
            ${envItem("DATABASE_URL", "postgres://...")}
            ${envItem("DATABASE_SCHEMA", "public")}
            ${envItem("DATABASE_SSL", "true | false")}
            ${envItem("DATABASE_SYNC_REQUIRED", "true | false")}
            ${envItem("AUTO_SYNC_ENABLED", "true | false")}
            ${envItem("AUTO_SYNC_INTERVAL_MINUTES", "360")}
            ${envItem("AUTO_SYNC_STALE_HOURS", "24")}
            ${envItem("AUTO_SYNC_MAX_FUNDS_PER_RUN", "12")}
            ${envItem("FUND_DISCOVERY_ENABLED", "true | false")}
            ${envItem("FUND_DISCOVERY_MIN_RETURN_PCT", "300")}
            ${envItem("FUND_DISCOVERY_SECTORS", "technology,newEnergy")}
            ${envItem("FUND_DISCOVERY_INDUSTRIES", "semiconductor,communication")}
            ${envItem("FUND_DISCOVERY_CONCEPTS", "ai,aiCompute")}
            ${envItem("CACHE_BACKEND", "upstash | none")}
            ${envItem("UPSTASH_REDIS_REST_URL", "https://...upstash.io")}
            ${envItem("UPSTASH_REDIS_REST_TOKEN", "required when CACHE_BACKEND=upstash")}
            ${envItem("STOCK_INSIGHT_CACHE_TTL_SECONDS", "600")}
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderFundsTable(funds, selectedFundCode = null) {
  return `
    <table>
      <thead>
        <tr>
          <th style="width:112px">代码</th><th>基金</th><th style="width:136px">近一年涨幅</th><th style="width:160px">经理</th><th style="width:136px">披露期</th><th style="width:92px">活跃变动</th><th style="width:120px"></th>
        </tr>
      </thead>
      <tbody>
        ${funds.map((fund) => `
          <tr class="overview-fund-row ${fund.code === selectedFundCode ? "active" : ""}" data-overview-fund="${fund.code}" tabindex="0" title="选择 ${escapeAttr(fund.name)} 查看权重变动">
            <td class="strong">${fund.code}</td>
            <td><div class="truncate strong">${escapeHtml(fund.name)}</div><div class="muted">${escapeHtml(fund.company)} · ${escapeHtml(fund.type)}</div></td>
            <td>${renderFundYearReturnCell(fund)}</td>
            <td>${renderFundManagerCell(fund)}</td>
            <td class="nowrap disclosure-period-cell">${escapeHtml(disclosurePeriodText(fund.latestSnapshot.period))}</td>
            <td><span class="badge neutral">${fund.summary.active}</span></td>
            <td><div class="actions"><button class="icon-btn" type="button" data-select-fund="${fund.code}" title="查看">${icon("eye")}</button><button class="icon-btn" type="button" data-sync="${fund.code}" title="同步">${icon("refresh")}</button><button class="icon-btn danger" type="button" data-remove="${fund.code}" title="移除跟踪基金" aria-label="移除 ${fund.code}">${icon("trash")}</button></div></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderDiscoveryOptionGroup(title, name, options, selectedValues = [], enabled = true) {
  return `
    <div class="field discovery-group">
      <span>${escapeHtml(title)}</span>
      <div class="checkbox-grid dense">
        ${options.map(([key, label]) => `
          <label class="check-chip">
            <input type="checkbox" name="${escapeAttr(name)}" value="${escapeAttr(key)}" ${selectedValues.includes(key) ? "checked" : ""} ${enabled ? "" : "disabled"} />
            <span>${escapeHtml(label)}</span>
          </label>
        `).join("")}
      </div>
    </div>
  `;
}

function renderFundManagerCell(fund) {
  const profile = state.fundProfiles[fund.code];
  const annualReturn = managerAnnualReturnFromProfile(profile);
  const profileLoaded = profile?.loaded && !profile.error;
  const loading = profile?.loading;
  const statusText = profileLoaded && Number.isFinite(annualReturn.value)
    ? `年均 ${formatNullablePercent(annualReturn.value)}`
    : loading
      ? "年均 同步中"
      : "年均 --";
  const className = profileLoaded && Number.isFinite(annualReturn.value)
    ? annualReturn.value >= 0 ? "up" : "down"
    : "neutral";
  const title = profileLoaded && annualReturn.source
    ? `${annualReturn.source}，任期 ${annualReturn.tenure || "-"}`
    : "滚动到可见区域后同步天天基金经理档案";

  return `
    <div class="manager-cell" data-manager-return-code="${escapeAttr(fund.code)}">
      <span class="manager-name">${escapeHtml(fund.manager || "-")}</span>
      <span class="manager-return-pill ${className}" title="${escapeAttr(title)}">${escapeHtml(statusText)}</span>
    </div>
  `;
}

function renderFundYearReturnCell(fund) {
  const performance = state.fundPerformances[fund.code];
  if (performance?.loading) {
    return `<span class="fund-return-pill neutral">同步中</span>`;
  }
  const value = performance?.returns?.year;
  const className = value > 0 ? "up" : value < 0 ? "down" : "neutral";
  return `<span class="fund-return-pill ${className}">${formatNullablePercent(value)}</span>`;
}

function renderChangeTable(changes, includeFund) {
  if (!changes.length) return `<div class="empty">没有匹配的持仓变动</div>`;
  return `
    <table class="change-table">
      <thead>
        <tr>
          ${includeFund ? `<th style="width:210px">基金</th>` : ""}
          <th>股票</th>
          <th style="width:96px">动作</th>
          <th style="width:96px">当前</th>
          <th style="width:96px">上期</th>
          <th style="width:96px">变化</th>
          <th style="width:96px">份额</th>
        </tr>
      </thead>
      <tbody>
        ${changes.map((change) => `
          <tr>
            ${includeFund ? `<td><div class="truncate strong">${escapeHtml(change.fundName)}</div><div class="muted">${change.fundCode}</div></td>` : ""}
            <td>
              <div class="stock-name-line">
                <span class="strong">${escapeHtml(change.stockName)}</span>
                <span class="muted nowrap">${change.stockCode}</span>
                <span class="stock-tag neutral">${escapeHtml(change.market)}</span>
              </div>
              <div class="muted truncate">${escapeHtml(change.industry)}</div>
            </td>
            <td><span class="badge ${change.action}">${escapeHtml(change.actionLabel)}</span></td>
            <td><div>${formatPercent(change.currentWeight)}</div><div class="muted nowrap">${formatMoneyWan(change.currentMarketValue)}</div></td>
            <td><div>${formatPercent(change.previousWeight)}</div><div class="muted nowrap">${formatMoneyWan(change.previousMarketValue)}</div></td>
            <td>
              <div class="${change.weightChange >= 0 ? "strong" : ""}">${signed(change.weightChange)}%</div>
              <div class="${change.marketValueChange >= 0 ? "strong" : "muted"} nowrap">${signedMoneyWan(change.marketValueChange)}</div>
            </td>
            <td>${signed(change.shareChangePct)}%</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderStockFocus(items) {
  if (!items.length) return `<div class="empty">暂无跨基金信号</div>`;
  return `
    <table>
      <thead><tr><th>股票</th><th style="width:92px">基金数</th><th style="width:112px">资金变化</th><th style="width:100px">仓位变化</th></tr></thead>
      <tbody>
        ${items.map((item) => `
          <tr>
            <td><div class="strong">${escapeHtml(item.stockName)}</div><div class="muted">${item.stockCode} · ${escapeHtml(item.industry)}</div></td>
            <td>${item.funds}</td>
            <td class="strong">${signedMoneyWan(item.netMarketValueChange)}</td>
            <td class="strong">${signed(item.netWeightChange)}%</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderStockLensRow(item, selectedStockCode, insight = null) {
  return `
    <tr class="${item.stockCode === selectedStockCode ? "selected-row" : ""}" data-stock-row="${item.stockCode}">
      <td>
        <div class="stock-name-line">
          <span class="strong">${escapeHtml(item.stockName)}</span>
          <span class="stock-code-inline">${item.stockCode}</span>
          ${renderDisclosureBacktestInline(item, insight)}
        </div>
        <div class="stock-tag-line">
          ${renderOwnershipTags(item, insight, { showDetail: false })}
          ${renderStockContextTags(item, insight, { conceptLimit: 2 })}
        </div>
      </td>
      <td><span class="count-pill total">${item.holdingFunds}</span></td>
      ${stockCountCell(item, "new")}
      ${stockCountCell(item, "increase")}
      ${stockCountCell(item, "decrease")}
      ${stockCountCell(item, "exit")}
      <td class="strong nowrap">${formatMoneyWan(item.currentMarketValue)}</td>
      <td class="${item.netMarketValueChange >= 0 ? "strong" : ""} nowrap">${signedMoneyWan(item.netMarketValueChange)}</td>
      <td class="strong nowrap">${signed(item.netWeightChange)}%</td>
    </tr>
  `;
}

function stockSummaryCard(action, label, value) {
  return `
    <button class="stock-summary-card ${action} ${state.stockLensFilter === action ? "active" : ""}" type="button" data-stock-lens-filter="${action}">
      <span>${escapeHtml(label)}</span>
      <strong>${value}</strong>
      <small>点击筛选${escapeHtml(label)}股票</small>
    </button>
  `;
}

function sortableHeader(key, label, style = "") {
  const active = state.stockSortKey === key;
  const arrow = active ? (state.stockSortDirection === "asc" ? "↑" : "↓") : "↕";
  return `
    <th ${style ? `style="${style}"` : ""}>
      <button class="sort-header ${active ? "active" : ""}" type="button" data-stock-sort="${key}">
        <span>${escapeHtml(label)}</span><span>${arrow}</span>
      </button>
    </th>
  `;
}

function stockCountCell(item, action) {
  const value = item.counts[action] || 0;
  return `
    <td>
      <button class="count-pill ${action} ${state.selectedStock === item.stockCode && state.stockActionFilter === action ? "active" : ""}" type="button" data-stock-action="${action}" data-stock-code="${item.stockCode}">
        ${value}
      </button>
    </td>
  `;
}

function stockMetricButton(item, action, label, value) {
  return `
    <button class="metric-button ${state.stockActionFilter === action ? "active" : ""}" type="button" data-stock-action="${action}" data-stock-code="${item.stockCode}">
      <span>${escapeHtml(label)}</span>
      <strong>${value}</strong>
    </button>
  `;
}

function scrollControlButtons(target) {
  return `
    <div class="panel-scroll-actions">
      <button class="icon-btn scroll-control" type="button" data-scroll-panel="${target}" data-scroll-direction="up" title="向上滑动" aria-label="向上滑动">${icon("chevron-up")}</button>
      <button class="icon-btn scroll-control" type="button" data-scroll-panel="${target}" data-scroll-direction="down" title="向下滑动" aria-label="向下滑动">${icon("chevron-down")}</button>
    </div>
  `;
}

function renderOwnershipTags(item, insight = null, options = {}) {
  const meta = getStockOwnership(item, insight);
  const tagClass = ownershipTagClass(meta);
  const detailTag = options.showDetail === false ? "" : `<span class="stock-tag neutral">${escapeHtml(meta.detail)}</span>`;
  return `
    <span class="stock-tag ${tagClass}">${escapeHtml(meta.label)}</span>
    ${detailTag}
  `;
}

function ownershipTagClass(meta = {}) {
  if (meta.label === "国资委") return "sasac-central";
  if (meta.label === "地方国资委") return "sasac-local";
  if (meta.label === "地方政府") return "local-government";
  if (meta.label === "无") return "no-sasac";
  if (meta.stateOwned === true) return "state-owned";
  if (meta.stateOwned === false) return "no-sasac";
  return "neutral";
}

function renderOwnershipDetailTag(item, insight = null) {
  const meta = getStockOwnership(item, insight);
  return meta.detail ? `<span class="stock-tag neutral">${escapeHtml(meta.detail)}</span>` : "";
}

function renderStockContextTags(item, insight = null, options = {}) {
  const industry = normalizeIndustry(item.industry);
  const conceptLimit = options.conceptLimit ?? 2;
  const concepts = coreConcepts(insight?.concepts || [], industry).slice(0, conceptLimit);
  const sector = industry || concepts[0] || "";
  const conceptTags = industry ? concepts : concepts.slice(1);
  return [
    sector ? `<span class="stock-tag sector" title="行业板块">${escapeHtml(sector)}</span>` : "",
    ...conceptTags.map((concept) => `<span class="stock-tag concept" title="核心概念">${escapeHtml(concept)}</span>`)
  ].join("");
}

function coreConcepts(concepts = [], industry = "") {
  const noisyTags = new Set([
    "沪股通",
    "深股通",
    "融资融券",
    "基金重仓",
    "机构重仓",
    "QFII重仓",
    "MSCI中国",
    "富时罗素",
    "标准普尔",
    "上证380",
    "中证500",
    "深证100R",
    "创业板综",
    "大盘股",
    "中盘股",
    "百元股",
    "权重股",
    "2025年报预增",
    "2026一季报预增"
  ]);
  const seen = new Set();
  return concepts.filter((concept) => {
    const value = String(concept || "").trim();
    if (!value || value === industry || noisyTags.has(value) || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function renderDisclosureBacktestTag(item, insight) {
  if (!item.latestDisclosureDate) return "";
  const result = getDisclosureReturn(insight, item.latestDisclosureDate);
  const value = result?.returnPct;
  if (!Number.isFinite(Number(value))) {
    const label = insight?.loaded ? "行情待补齐" : "披露后同步中";
    return `<span class="stock-tag backtest neutral">${label}</span>`;
  }
  const className = value > 0 ? "up" : value < 0 ? "down" : "neutral";
  return `<span class="stock-tag backtest ${className}">披露后 ${formatNullablePercent(value)}</span>`;
}

function renderDisclosureBacktestInline(item, insight) {
  if (!item.latestDisclosureDate) return "";
  const result = getDisclosureReturn(insight, item.latestDisclosureDate);
  const value = result?.returnPct;
  if (!Number.isFinite(Number(value))) {
    const label = insight?.loaded ? "行情待补齐" : "披露后同步中";
    return `<span class="stock-tag backtest neutral">${label}</span>`;
  }
  const className = value > 0 ? "up" : value < 0 ? "down" : "neutral";
  return `<span class="stock-tag backtest ${className}">披露后 ${formatNullablePercent(value)}</span>`;
}

function renderStockMarketInsight(insight) {
  if (!insight || insight.loading) {
    return `
      <div class="insight-block">
        <div class="insight-loading">行情和概念数据加载中</div>
      </div>
    `;
  }

  return `
    <div class="insight-block">
      ${renderStockFundamentals(insight.fundamentals)}
      <div class="return-grid">
        ${returnItem("近一日", insight.returns.day1)}
        ${returnItem("近三日", insight.returns.day3)}
        ${returnItem("近七日", insight.returns.day7)}
        ${returnItem("近三十日", insight.returns.day30)}
        ${returnItem("近一季度", insight.returns.quarter)}
        ${returnItem("近一年", insight.returns.year)}
      </div>
      <div class="concept-section">
        <div class="detail-title">
          <strong>相关概念板块</strong>
          <span class="muted">${insight.latestTradeDate || "-"}</span>
        </div>
        <div class="concept-list">
          ${(insight.concepts || []).length
            ? insight.concepts.map((concept) => `<span class="concept-chip">${escapeHtml(concept)}</span>`).join("")
            : `<span class="muted">暂无概念数据</span>`}
        </div>
      </div>
    </div>
  `;
}

function renderStockFundamentals(fundamentals) {
  const sourceText = fundamentals?.source === "eastmoney-quote"
    ? "东方财富实时行情"
    : fundamentals?.source === "tencent-quote"
      ? "腾讯实时行情"
      : "基础指标待同步";
  const currencyText = currencyLabel(fundamentals?.currency);
  const metrics = [
    ["最新价", formatQuotePrice(fundamentals?.latestPrice, fundamentals?.currency), trendClass(fundamentals?.changePct)],
    ["涨跌幅", formatNullablePercent(fundamentals?.changePct), trendClass(fundamentals?.changePct)],
    ["总市值", formatLargeQuoteAmount(fundamentals?.marketCap), ""],
    ["流通市值", formatLargeQuoteAmount(fundamentals?.floatMarketCap), ""],
    ["市盈率(动)", formatRatio(fundamentals?.peDynamic), ""],
    ["市净率", formatRatio(fundamentals?.pb), ""],
    ["换手率", formatNullablePercent(fundamentals?.turnoverRate), ""],
    ["成交额", formatLargeQuoteAmount(fundamentals?.amount), ""]
  ];

  return `
    <div class="fundamental-section">
      <div class="detail-title">
        <strong>基础指标</strong>
        <span class="muted">${currencyText ? `${currencyText} · ` : ""}${sourceText}</span>
      </div>
      <div class="fundamental-grid">
        ${metrics.map(([label, value, className]) => fundamentalMetric(label, value, className)).join("")}
      </div>
    </div>
  `;
}

function fundamentalMetric(label, value, className = "") {
  return `
    <div class="fundamental-item">
      <span>${escapeHtml(label)}</span>
      <strong class="${className}">${escapeHtml(value)}</strong>
    </div>
  `;
}

function returnItem(label, value) {
  const className = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return `
    <div class="return-item ${className}">
      <span>${escapeHtml(label)}</span>
      <strong>${formatNullablePercent(value)}</strong>
    </div>
  `;
}

function renderDisclosureReturnCell(detail, insight) {
  const result = getDisclosureReturn(insight, detail.currentAsOfDate);
  const value = result?.returnPct;
  const className = value > 0 ? "strong" : "muted";
  return `
    <div class="${className} nowrap">${formatNullablePercent(value)}</div>
    <div class="muted nowrap">${detail.currentAsOfDate || "-"}</div>
  `;
}

function renderStockDetailTable(details, insight) {
  if (!details.length) return `<div class="empty compact">该动作下暂无基金明细</div>`;
  return `
    <table class="compact-table">
      <thead>
        <tr>
          <th>基金</th>
          <th style="width:92px">动作</th>
          <th style="width:92px">当前</th>
          <th style="width:92px">上期</th>
          <th style="width:92px">变化</th>
          <th style="width:96px">披露后</th>
          <th style="width:66px"></th>
        </tr>
      </thead>
      <tbody>
        ${details.map((detail) => `
          <tr>
            <td><div class="truncate strong">${escapeHtml(detail.fundName)}</div><div class="muted">${detail.fundCode}</div></td>
            <td><span class="badge ${detail.action}">${escapeHtml(stockActionLabel(detail.action))}</span></td>
            <td><div>${formatPercent(detail.currentWeight)}</div><div class="muted nowrap">${formatMoneyWan(detail.currentMarketValue)}</div></td>
            <td><div>${formatPercent(detail.previousWeight)}</div><div class="muted nowrap">${formatMoneyWan(detail.previousMarketValue)}</div></td>
            <td>
              <div class="strong">${signed(detail.weightChange)}%</div>
              <div class="${detail.marketValueChange >= 0 ? "strong" : "muted"} nowrap">${signedMoneyWan(detail.marketValueChange)}</div>
            </td>
            <td>${renderDisclosureReturnCell(detail, insight)}</td>
            <td><button class="icon-btn" type="button" data-select-fund="${detail.fundCode}" title="查看基金">${icon("eye")}</button></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderCatalog() {
  return `
    <table>
      <thead><tr><th style="width:120px">代码</th><th>基金</th><th style="width:120px">经理</th><th style="width:120px">规模</th><th style="width:120px">状态</th><th style="width:80px"></th></tr></thead>
      <tbody id="catalogBody">
        ${state.dashboard.funds.map((fund) => `
          <tr>
            <td class="strong">${fund.code}</td>
            <td><div class="strong">${escapeHtml(fund.name)}</div><div class="muted">${escapeHtml(fund.company)}</div></td>
            <td>${escapeHtml(fund.manager)}</td>
            <td>${fund.aum} 亿</td>
            <td><span class="badge neutral">已跟踪</span></td>
            <td><button class="icon-btn" type="button" data-sync="${fund.code}" title="同步">${icon("refresh")}</button></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderFilter() {
  return `
    <div class="segmented">
      ${["all", "new", "increase", "decrease", "exit", "unchanged"].map((key) => `
        <button type="button" data-filter="${key}" class="${state.changeFilter === key ? "active" : ""}">${actionText[key]}</button>
      `).join("")}
    </div>
  `;
}

function renderBarList(changes) {
  if (!changes.length) return `<div class="empty">暂无显著变动</div>`;
  const max = Math.max(...changes.map((item) => Math.abs(item.weightChange)), 0.1);
  return `
    <div class="bar-list">
      ${changes.map((change) => `
        <div class="bar-row">
          <div class="truncate"><strong>${escapeHtml(change.stockName)}</strong><div class="muted">${change.stockCode}</div></div>
          <div class="bar-track"><div class="bar ${change.action}" style="width:${Math.max(8, Math.abs(change.weightChange) / max * 100)}%"></div></div>
          <div class="strong nowrap">${signed(change.weightChange)}%</div>
        </div>
      `).join("")}
    </div>
  `;
}

function bindShellEvents() {
  document.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      setPage(button.dataset.page);
    });
  });

  document.querySelector("#quickAddForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    await addFund(code);
  });

  const periodToggle = document.querySelector("[data-period-toggle]");
  if (periodToggle) {
    periodToggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      markUserInteraction();
      setPeriodDropdownOpen(!state.periodDropdownOpen);
    });
  }

  document.querySelectorAll("[data-period-option]").forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      markUserInteraction();
      await applyPeriodFilter(button.dataset.periodOption || "latest");
    });
  });

  const periodMenu = document.querySelector("[data-period-menu]");
  if (periodMenu) {
    periodMenu.addEventListener("click", (event) => {
      event.stopPropagation();
    });
  }

  document.querySelector("#logoutBtn").addEventListener("click", async () => {
    await api("/api/logout", { method: "POST" });
    state.user = null;
    state.dashboard = null;
    renderAuth();
  });

  document.querySelectorAll("[data-select-fund]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedFund = button.dataset.selectFund;
      setPage("funds", { force: true });
    });
  });

  document.querySelectorAll("[data-overview-fund]").forEach((row) => {
    const selectOverviewFund = () => {
      state.selectedFund = row.dataset.overviewFund;
      setPage("overview", { force: true });
    };
    row.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      selectOverviewFund();
    });
    row.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      selectOverviewFund();
    });
  });

  document.querySelectorAll("[data-fund-profile]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedFund = button.dataset.fundProfile;
      state.fundProfileOpen = false;
      setPage("fundProfile", { force: true });
    });
  });

  const fundProfileClose = document.querySelector("[data-fund-profile-close]");
  if (fundProfileClose) {
    fundProfileClose.addEventListener("click", () => {
      state.fundProfileOpen = false;
      setPage("funds", { force: true });
    });
  }

  document.querySelectorAll("[data-sync]").forEach((button) => {
    button.addEventListener("click", async () => {
      await api(`/api/tracked-funds/${button.dataset.sync}/sync`, { method: "POST" });
      showToast(`${button.dataset.sync} 同步完成`);
      await loadDashboard();
    });
  });

  const syncAllButton = document.querySelector("[data-sync-all]");
  if (syncAllButton) {
    syncAllButton.addEventListener("click", async () => {
      const result = await api("/api/provider/sync-all", { method: "POST" });
      showToast(`同步完成：成功 ${result.synced} 只，失败 ${result.failed.length} 只`);
      await loadDashboard();
    });
  }

  const databaseSyncButton = document.querySelector("[data-database-sync]");
  if (databaseSyncButton) {
    databaseSyncButton.addEventListener("click", async () => {
      databaseSyncButton.disabled = true;
      try {
        const result = await api("/api/database/sync", { method: "POST" });
        showToast(result.enabled === false
          ? "未配置 DATABASE_URL，暂未执行入库"
          : `入库完成：${result.counts.funds} 只基金，${result.counts.holdings} 条持仓，${result.counts.holdingChanges} 条变动`);
        await loadDashboard();
      } catch (error) {
        showToast(error.message || "同步入库失败");
      } finally {
        databaseSyncButton.disabled = false;
      }
    });
  }

  const quarterlyArchiveButton = document.querySelector("[data-quarterly-archive-run]");
  if (quarterlyArchiveButton) {
    quarterlyArchiveButton.addEventListener("click", async () => {
      quarterlyArchiveButton.disabled = true;
      try {
        const result = await api("/api/provider/archive-quarter", { method: "POST" });
        if (result.enabled === false) {
          showToast(result.message || "未配置 DATABASE_URL，暂未执行季度归档");
        } else {
          showToast(`季度归档：成功 ${result.synced} 只，待披露 ${result.stale} 只，失败 ${result.failed} 只`);
        }
        await loadDashboard();
      } catch (error) {
        showToast(error.message || "季度归档失败");
      } finally {
        quarterlyArchiveButton.disabled = false;
      }
    });
  }

  document.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", async () => {
      const code = button.dataset.remove;
      try {
        await api(`/api/tracked-funds/${code}`, { method: "DELETE" });
        if (state.selectedFund === code) state.selectedFund = null;
        showToast(`${code} 已移除`);
        await loadDashboard();
      } catch (error) {
        showToast(error.message || "移除失败");
      }
    });
  });

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.changeFilter = button.dataset.filter;
      renderShell();
    });
  });

  document.querySelectorAll("[data-stock-row]").forEach((row) => {
    row.addEventListener("click", (event) => {
      if (event.target.closest("[data-stock-action]")) return;
      markUserInteraction();
      const changedStock = state.selectedStock !== row.dataset.stockRow;
      state.selectedStock = row.dataset.stockRow;
      state.stockActionFilter = "all";
      if (changedStock) resetScrollRegion("stock-detail");
      if (changedStock) requestSelectedStockReveal();
      renderShell();
      loadSelectedStockInsight();
    });
  });

  document.querySelectorAll("[data-stock-action]").forEach((button) => {
    button.addEventListener("click", () => {
      markUserInteraction();
      const changedStock = state.selectedStock !== button.dataset.stockCode;
      state.selectedStock = button.dataset.stockCode;
      state.stockActionFilter = button.dataset.stockAction;
      if (changedStock) resetScrollRegion("stock-detail");
      if (changedStock) requestSelectedStockReveal();
      renderShell();
      loadSelectedStockInsight();
    });
  });

  document.querySelectorAll("[data-stock-lens-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      markUserInteraction();
      const next = button.dataset.stockLensFilter;
      state.stockLensFilter = state.stockLensFilter === next ? "all" : next;
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  });

  document.querySelectorAll("[data-stock-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      markUserInteraction();
      const nextKey = button.dataset.stockSort;
      if (state.stockSortKey === nextKey) {
        state.stockSortDirection = state.stockSortDirection === "asc" ? "desc" : "asc";
      } else {
        state.stockSortKey = nextKey;
        state.stockSortDirection = nextKey === "stockName" ? "asc" : "desc";
      }
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  });

  const stockTagToggle = document.querySelector("[data-stock-tag-toggle]");
  if (stockTagToggle) {
    stockTagToggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      markUserInteraction();
      setStockTagFilterOpen(!state.stockTagFilterOpen);
    });
  }

  const stockTagMenu = document.querySelector("[data-stock-tag-menu]");
  if (stockTagMenu) {
    stockTagMenu.addEventListener("click", (event) => {
      event.stopPropagation();
    });
  }

  document.querySelectorAll("[data-stock-tag-option]").forEach((input) => {
    input.addEventListener("change", () => {
      setStockTagFilterOption(input.dataset.stockTagOption, input.value, input.checked);
    });
  });

  const stockTagApply = document.querySelector("[data-stock-tag-apply]");
  if (stockTagApply) {
    stockTagApply.addEventListener("click", () => {
      markUserInteraction();
      state.stockTagFilters = cloneStockTagFilters(state.stockTagDraftFilters);
      state.stockTagFilterOpen = false;
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  }

  const stockTagClear = document.querySelector("[data-stock-tag-clear]");
  if (stockTagClear) {
    stockTagClear.addEventListener("click", () => {
      markUserInteraction();
      state.stockTagFilters = emptyStockTagFilters();
      state.stockTagDraftFilters = emptyStockTagFilters();
      state.stockTagFilterOpen = false;
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  }

  const stockRangeToggle = document.querySelector("[data-stock-range-toggle]");
  if (stockRangeToggle) {
    stockRangeToggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      markUserInteraction();
      setStockRangeFilterOpen(!state.stockRangeFilterOpen);
    });
  }

  const stockRangeMenu = document.querySelector("[data-stock-range-menu]");
  if (stockRangeMenu) {
    stockRangeMenu.addEventListener("click", (event) => {
      event.stopPropagation();
    });
  }

  document.querySelectorAll("[data-stock-range-operator]").forEach((select) => {
    select.addEventListener("change", () => {
      setStockRangeFilterField(select.dataset.stockRangeOperator, "operator", select.value);
    });
  });

  document.querySelectorAll("[data-stock-range-value]").forEach((input) => {
    input.addEventListener("input", () => {
      setStockRangeFilterField(input.dataset.stockRangeValue, "value", input.value);
    });
  });

  const stockReturnDirection = document.querySelector("[data-stock-return-direction]");
  if (stockReturnDirection) {
    stockReturnDirection.addEventListener("change", () => {
      setStockReturnDirectionFilter(stockReturnDirection.value);
    });
  }

  const stockRangeApply = document.querySelector("[data-stock-range-apply]");
  if (stockRangeApply) {
    stockRangeApply.addEventListener("click", () => {
      markUserInteraction();
      state.stockRangeFilters = cloneStockRangeFilters(state.stockRangeDraftFilters);
      state.stockRangeFilterOpen = false;
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  }

  const stockRangeClear = document.querySelector("[data-stock-range-clear]");
  if (stockRangeClear) {
    stockRangeClear.addEventListener("click", () => {
      markUserInteraction();
      state.stockRangeFilters = emptyStockRangeFilters();
      state.stockRangeDraftFilters = emptyStockRangeFilters();
      state.stockRangeFilterOpen = false;
      resetStockLensResultsView();
      renderShell();
      loadSelectedStockInsight();
    });
  }

  document.querySelectorAll("[data-scroll-panel]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      markUserInteraction();
      scrollPanel(button.dataset.scrollPanel, button.dataset.scrollDirection);
    });
  });

  document.querySelectorAll("[data-scroll-region]").forEach((region) => {
    region.addEventListener("scroll", () => {
      const key = region.dataset.scrollRegion;
      if (!key) return;
      state.pendingScrollResets.delete(key);
      state.pendingSelectedStockReveal = false;
      state.scrollPositions[key] = region.scrollTop;
      markUserInteraction();
    }, { passive: true });
  });

  const inviteForm = document.querySelector("#inviteForm");
  if (inviteForm) {
    inviteForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      await api("/api/users/invite", {
        method: "POST",
        body: {
          email: form.get("email"),
          role: form.get("role"),
          team: form.get("team")
        }
      });
      showToast("邀请已创建");
      await loadDashboard();
    });
  }

  const settingsForm = document.querySelector("#settingsForm");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await api("/api/settings", {
          method: "PATCH",
          body: settingsPayloadFromForm(event.currentTarget)
        });
        showToast("设置已保存");
        await loadDashboard();
      } catch (error) {
        showToast(error.message || "设置保存失败");
      }
    });
  }

  const fundDiscoveryButton = document.querySelector("[data-fund-discovery-run]");
  if (fundDiscoveryButton) {
    fundDiscoveryButton.addEventListener("click", async () => {
      fundDiscoveryButton.disabled = true;
      try {
        const form = document.querySelector("#settingsForm");
        if (form) {
          await api("/api/settings", {
            method: "PATCH",
            body: settingsPayloadFromForm(form)
          });
        }
        const result = await api("/api/fund-discovery/run", { method: "POST" });
        showToast(result.enabled === false
          ? "主动选基未开启"
          : `主动选基完成：新增 ${result.added || 0} 只，失败 ${result.failed || 0} 只`);
        await loadDashboard();
      } catch (error) {
        showToast(error.message || "主动选基执行失败");
      } finally {
        fundDiscoveryButton.disabled = false;
      }
    });
  }
}

async function applyPeriodFilter(nextPeriod) {
  const period = nextPeriod || "latest";
  if (state.periodFilter === period) {
    setPeriodDropdownOpen(false);
    return;
  }
  state.periodDropdownOpen = false;
  state.periodFilter = period;
  state.selectedFund = null;
  state.selectedStock = null;
  state.stockActionFilter = "all";
  state.stockLensFilter = "all";
  state.stockTagFilterOpen = false;
  state.stockTagFilters = emptyStockTagFilters();
  state.stockTagDraftFilters = emptyStockTagFilters();
  state.stockRangeFilterOpen = false;
  resetStockInsightHydration();
  await loadDashboard();
  if (state.page === "stocks") {
    window.setTimeout(() => loadAllStockInsights(), 0);
  }
}

function resetStockInsightHydration() {
  state.stockInsightHydrationRun += 1;
  state.stockInsightsHydrating = false;
  state.stockInsightProgress = { loaded: 0, total: 0 };
}

function setPeriodDropdownOpen(open) {
  state.periodDropdownOpen = open;
  if (open) {
    setStockTagFilterOpen(false);
    setStockRangeFilterOpen(false);
  }
  const root = document.querySelector("[data-period-filter]");
  if (!root) return;
  root.classList.toggle("open", open);
  const trigger = root.querySelector("[data-period-toggle]");
  const menu = root.querySelector("[data-period-menu]");
  if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (menu) menu.hidden = !open;
}

function setStockTagFilterOpen(open) {
  state.stockTagFilterOpen = open;
  state.stockTagDraftFilters = cloneStockTagFilters(state.stockTagFilters);
  if (open) {
    state.periodDropdownOpen = false;
    setStockRangeFilterOpen(false);
  }
  const root = document.querySelector("[data-stock-tag-filter]");
  if (!root) return;
  root.classList.toggle("open", open);
  const trigger = root.querySelector("[data-stock-tag-toggle]");
  const menu = root.querySelector("[data-stock-tag-menu]");
  if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (menu) menu.hidden = !open;
}

function setStockRangeFilterOpen(open) {
  state.stockRangeFilterOpen = open;
  state.stockRangeDraftFilters = cloneStockRangeFilters(state.stockRangeFilters);
  if (open) {
    state.periodDropdownOpen = false;
    setStockTagFilterOpen(false);
  }
  const root = document.querySelector("[data-stock-range-filter]");
  if (!root) return;
  root.classList.toggle("open", open);
  const trigger = root.querySelector("[data-stock-range-toggle]");
  const menu = root.querySelector("[data-stock-range-menu]");
  if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (menu) menu.hidden = !open;
}

function markUserInteraction() {
  state.lastUserInteractionAt = Date.now();
}

function settingsPayloadFromForm(formElement) {
  const form = new FormData(formElement);
  return {
    organizationName: form.get("organizationName"),
    retentionQuarters: Number(form.get("retentionQuarters")),
    alertThreshold: Number(form.get("alertThreshold")),
    autoSyncEnabled: form.get("autoSyncEnabled") === "true",
    autoSyncIntervalMinutes: Number(form.get("autoSyncIntervalMinutes")),
    autoSyncStaleHours: Number(form.get("autoSyncStaleHours")),
    autoSyncMaxFundsPerRun: Number(form.get("autoSyncMaxFundsPerRun")),
    fundDiscoveryEnabled: form.get("fundDiscoveryEnabled") === "true",
    fundDiscoveryReturnPeriod: form.get("fundDiscoveryReturnPeriod"),
    fundDiscoveryMinReturnPct: Number(form.get("fundDiscoveryMinReturnPct")),
    fundDiscoverySectors: form.getAll("fundDiscoverySectors"),
    fundDiscoveryIndustries: form.getAll("fundDiscoveryIndustries"),
    fundDiscoveryConcepts: form.getAll("fundDiscoveryConcepts"),
    fundDiscoveryMaxFundsPerRun: Number(form.get("fundDiscoveryMaxFundsPerRun")),
    fundDiscoveryMaxRankRecords: Number(form.get("fundDiscoveryMaxRankRecords")),
    quarterlyArchiveEnabled: form.get("quarterlyArchiveEnabled") === "true",
    quarterlyArchiveMaxFundsPerRun: Number(form.get("quarterlyArchiveMaxFundsPerRun")),
    quarterlyArchiveTopline: Number(form.get("quarterlyArchiveTopline")),
    quarterlyArchiveRetryDelayMs: Number(form.get("quarterlyArchiveRetryDelayMs")),
    cloudRegion: form.get("cloudRegion")
  };
}

async function addFund(code) {
  try {
    const result = await api("/api/tracked-funds", { method: "POST", body: { code } });
    showToast(result.alreadyTracked ? "该基金已在跟踪池中" : "基金已加入跟踪池");
    await loadDashboard();
  } catch (error) {
    showToast(error.message || "添加失败");
  }
}

async function loadSelectedFundProfile() {
  const selected = state.dashboard?.funds.find((fund) => fund.code === state.selectedFund);
  if (!selected) return;
  await loadFundProfile(selected);

  if (state.page === "fundProfile" && state.selectedFund === selected.code) {
    scheduleRenderForPage("fundProfile", 60);
  }
}

async function loadFundProfile(fund) {
  const cached = state.fundProfiles[fund.code];
  if (cached?.loaded || cached?.loading) return cached;

  state.fundProfiles[fund.code] = { loading: true };
  try {
    state.fundProfiles[fund.code] = {
      ...(await api(`/api/funds/${fund.code}/profile`)),
      loaded: true
    };
  } catch (error) {
    state.fundProfiles[fund.code] = {
      loaded: true,
      error: error.message,
      basic: {
        code: fund.code,
        shortName: fund.name,
        fullName: fund.name,
        type: fund.type,
        company: fund.company,
        managers: String(fund.manager || "").split(/[、,，\s]+/).filter(Boolean),
        fees: {}
      },
      strategy: {},
      managers: [],
      managerChanges: []
    };
  }
  return state.fundProfiles[fund.code];
}

async function loadSelectedFundPerformance() {
  const selected = state.dashboard?.funds.find((fund) => fund.code === state.selectedFund);
  if (!selected) return;
  const cached = state.fundPerformances[selected.code];
  if (cached?.loaded || cached?.loading) return;
  await loadFundPerformance(selected);

  if ((state.page === "funds" || state.page === "fundProfile") && state.selectedFund === selected.code) {
    scheduleRenderForPage(state.page, 80);
  }
}

async function loadOverviewFundPerformances() {
  if (state.fundPerformancesHydrating) return;
  const funds = state.dashboard?.funds || [];
  const pending = funds.filter((fund) => {
    const cached = state.fundPerformances[fund.code];
    return !cached?.loaded && !cached?.loading;
  });
  if (!pending.length) return;

  state.fundPerformancesHydrating = true;
  const concurrency = 5;
  try {
    for (let index = 0; index < pending.length; index += concurrency) {
      if (state.page !== "overview") break;
      const batch = pending.slice(index, index + concurrency);
      await Promise.allSettled(batch.map((fund) => loadFundPerformance(fund)));
      if (state.page === "overview") scheduleRenderForPage("overview", 180);
    }
  } finally {
    state.fundPerformancesHydrating = false;
    if (state.page === "overview") scheduleRenderForPage("overview", 80);
  }
}

function hydrateVisibleManagerReturns() {
  if (state.page !== "overview") return;
  if (managerReturnObserver) {
    managerReturnObserver.disconnect();
    managerReturnObserver = null;
  }

  const nodes = [...document.querySelectorAll("[data-manager-return-code]")];
  if (!nodes.length) return;

  const hydrateNode = (node) => {
    const code = node.dataset.managerReturnCode;
    const fund = state.dashboard?.funds.find((item) => item.code === code);
    if (!fund) return;
    const cached = state.fundProfiles[fund.code];
    if (cached?.loaded || cached?.loading) return;
    loadFundProfile(fund).finally(() => {
      if (state.page === "overview") scheduleRenderForPage("overview", 180);
    });
  };

  if (!("IntersectionObserver" in window)) {
    nodes.slice(0, 18).forEach(hydrateNode);
    return;
  }

  managerReturnObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      managerReturnObserver?.unobserve(entry.target);
      hydrateNode(entry.target);
    });
  }, { rootMargin: "260px 0px" });

  nodes.forEach((node) => managerReturnObserver.observe(node));
}

async function loadFundPerformance(fund) {
  const cached = state.fundPerformances[fund.code];
  if (cached?.loaded || cached?.loading) return cached;

  state.fundPerformances[fund.code] = { loading: true };
  try {
    state.fundPerformances[fund.code] = {
      ...(await api(`/api/funds/${fund.code}/performance`)),
      loaded: true
    };
  } catch (error) {
    state.fundPerformances[fund.code] = {
      loaded: true,
      error: error.message,
      returns: { day1: null, day3: null, day7: null, day30: null, quarter: null, year: null }
    };
  }
  return state.fundPerformances[fund.code];
}

async function loadSelectedFundHoldingInsights() {
  const selected = state.dashboard?.funds.find((fund) => fund.code === state.selectedFund);
  if (!selected) return;
  const items = uniqueStockInsightItems(fundHoldingInsightItems(selected));
  const pending = items.filter((item) => {
    const cached = state.stockInsights[stockInsightKey(item)];
    return !cached?.loaded && !cached?.loading;
  });
  if (!pending.length) return;

  const selectedCode = selected.code;
  const concurrency = 4;
  for (let index = 0; index < pending.length; index += concurrency) {
    if (state.page !== "funds" || state.selectedFund !== selectedCode) break;
    const batch = pending.slice(index, index + concurrency);
    await Promise.allSettled(batch.map((item) => loadStockInsight(item)));
    if (state.page === "funds" && state.selectedFund === selectedCode) scheduleRenderForPage("funds", 180);
  }
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.message || payload.error || "请求失败");
  }
  return payload;
}

async function loadAllStockInsights() {
  if (state.stockInsightsHydrating) return;
  const runId = state.stockInsightHydrationRun + 1;
  state.stockInsightHydrationRun = runId;
  const items = uniqueStockInsightItems(buildStockLensItems());
  if (!items.length) return;

  const pending = items.filter((item) => {
    const cached = state.stockInsights[stockInsightKey(item)];
    return !cached?.loaded && !cached?.loading;
  });
  state.stockInsightProgress = { loaded: items.length - pending.length, total: items.length };
  if (!pending.length) return;

  state.stockInsightsHydrating = true;
  if (state.page === "stocks") scheduleRenderForPage("stocks", 220);

  const concurrency = 6;
  try {
    const selectedStockCode = state.selectedStock;
    pending.sort((a, b) => {
      if (a.stockCode === selectedStockCode) return -1;
      if (b.stockCode === selectedStockCode) return 1;
      return 0;
    });
    for (let index = 0; index < pending.length; index += concurrency) {
      if (state.page !== "stocks" || state.stockInsightHydrationRun !== runId) break;
      const batch = pending.slice(index, index + concurrency);
      await Promise.allSettled(batch.map((item) => loadStockInsight(item)));
      if (state.stockInsightHydrationRun !== runId) break;
      state.stockInsightProgress = {
        loaded: Math.min(items.length, items.length - pending.length + index + batch.length),
        total: items.length
      };
      if (state.page === "stocks") scheduleRenderForPage("stocks", 260);
    }
  } finally {
    if (state.stockInsightHydrationRun !== runId) return;
    state.stockInsightsHydrating = false;
    state.stockInsightProgress = { loaded: items.length, total: items.length };
    if (state.page === "stocks") scheduleRenderForPage("stocks", 450);
  }
}

function fundHoldingInsightItems(fund) {
  return fund.changes
    .filter((change) => change.currentWeight > 0)
    .map((change) => fundHoldingInsightItem(fund, change));
}

function fundHoldingInsightItem(fund, change) {
  return {
    stockCode: change.stockCode,
    stockName: change.stockName,
    market: change.market,
    disclosureDates: fund.latestSnapshot?.asOfDate ? [fund.latestSnapshot.asOfDate] : []
  };
}

async function loadStockInsight(stock) {
  const selected = stock;
  const key = stockInsightKey(selected);
  if (state.stockInsights[key]?.loaded || state.stockInsights[key]?.loading) return state.stockInsights[key];

  state.stockInsights[key] = { loading: true };
  try {
    const params = new URLSearchParams({
      code: selected.stockCode,
      market: selected.market,
      name: selected.stockName
    });
    if (selected.disclosureDates?.length) {
      params.set("fromDates", selected.disclosureDates.join(","));
    }
    state.stockInsights[key] = {
      ...(await api(`/api/stocks/insight?${params.toString()}`)),
      loaded: true
    };
  } catch (error) {
    state.stockInsights[key] = {
      loaded: true,
      error: error.message,
      returns: { day1: null, day3: null, day7: null, day30: null, quarter: null, year: null },
      disclosureReturns: {},
      concepts: [],
      fundamentals: null
    };
  }
  return state.stockInsights[key];
}

async function loadSelectedStockInsight() {
  if (state.page !== "stocks" || !state.selectedStock) return;
  const selected = buildStockLensItems().find((item) => item.stockCode === state.selectedStock);
  if (!selected) return;
  await loadStockInsight(selected);
  if (state.page === "stocks" && state.selectedStock === selected.stockCode) {
    scheduleRenderForPage("stocks", 80);
  }
}

function stockInsightKey(stock) {
  return `${stock.market}.${stock.stockCode}.${(stock.disclosureDates || []).join("|")}`;
}

function uniqueStockInsightItems(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = stockInsightKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function stockInsightStatusText(items) {
  const uniqueItems = uniqueStockInsightItems(items);
  const total = uniqueItems.length;
  const loaded = uniqueItems.filter((item) => state.stockInsights[stockInsightKey(item)]?.loaded).length;
  const ready = uniqueItems.filter((item) => isStockInsightReady(item, state.stockInsights[stockInsightKey(item)])).length;
  if (state.stockInsightsHydrating) {
    const progressLoaded = Math.max(loaded, state.stockInsightProgress.loaded || 0);
    return `${ready} / ${total} 个股信息 · 请求 ${Math.min(progressLoaded, total)} / ${total}`;
  }
  const incomplete = Math.max(0, total - ready);
  return incomplete ? `${ready} / ${total} 个股信息 · ${incomplete} 待补齐` : `${ready} / ${total} 个股信息`;
}

function isStockInsightReady(item, insight) {
  if (!insight?.loaded || insight.error) return false;
  const ownershipReady = insight.ownership?.stateOwned === true || insight.ownership?.stateOwned === false;
  const disclosureReady = !item.latestDisclosureDate || Number.isFinite(Number(getDisclosureReturn(insight, item.latestDisclosureDate)?.returnPct));
  return ownershipReady && disclosureReady;
}

function captureScrollRegions() {
  state.scrollPositions.__body = document.scrollingElement?.scrollTop || 0;
  document.querySelectorAll("[data-scroll-region]").forEach((region) => {
    const key = region.dataset.scrollRegion;
    state.scrollPositions[key] = state.pendingScrollResets.has(key) ? 0 : region.scrollTop;
  });
}

function restoreScrollRegions() {
  window.requestAnimationFrame(() => {
    const bodyTop = state.scrollPositions.__body;
    if (Number.isFinite(bodyTop)) document.scrollingElement.scrollTop = bodyTop;
    document.querySelectorAll("[data-scroll-region]").forEach((region) => {
      const top = state.scrollPositions[region.dataset.scrollRegion];
      if (Number.isFinite(top)) region.scrollTop = top;
    });
    if (state.page === "stocks" && state.pendingSelectedStockReveal) keepSelectedStockVisible();
    state.pendingSelectedStockReveal = false;
    state.pendingScrollResets.clear();
  });
}

function resetScrollRegion(name) {
  state.pendingScrollResets.add(name);
  state.scrollPositions[name] = 0;
}

function requestSelectedStockReveal() {
  state.pendingSelectedStockReveal = true;
}

function keepSelectedStockVisible() {
  const region = document.querySelector('[data-scroll-region="stock-list"]');
  if (!region || !state.selectedStock) return;
  const row = [...region.querySelectorAll("[data-stock-row]")]
    .find((item) => item.dataset.stockRow === state.selectedStock);
  if (!row) return;

  const regionBox = region.getBoundingClientRect();
  const rowBox = row.getBoundingClientRect();
  const margin = 18;
  if (rowBox.top < regionBox.top + margin) {
    region.scrollTop -= regionBox.top + margin - rowBox.top;
  } else if (rowBox.bottom > regionBox.bottom - margin) {
    region.scrollTop += rowBox.bottom - (regionBox.bottom - margin);
  }
  state.scrollPositions["stock-list"] = region.scrollTop;
}

function scrollPanel(target, direction) {
  const region = document.querySelector(`[data-scroll-region="${target}"]`);
  if (!region) return;
  const sign = direction === "up" ? -1 : 1;
  const distance = Math.max(220, Math.floor(region.clientHeight * 0.82));
  const maxTop = Math.max(0, region.scrollHeight - region.clientHeight);
  const nextTop = Math.max(0, Math.min(maxTop, region.scrollTop + sign * distance));
  state.pendingScrollResets.delete(target);
  try {
    if (typeof region.scrollTo === "function") {
      region.scrollTo({ top: nextTop, behavior: "auto" });
    } else {
      region.scrollTop = nextTop;
    }
  } catch {
    region.scrollTop = nextTop;
  }
  state.scrollPositions[target] = region.scrollTop;
}

function showToast(message) {
  state.toast = message;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    state.toast = "";
    renderShell();
  }, 2200);
}

function filterChanges(changes) {
  if (state.changeFilter === "all") return changes;
  return changes.filter((item) => item.action === state.changeFilter);
}

function buildStockLensItems() {
  const changes = state.dashboard?.allChanges || [];
  const byStock = new Map();

  for (const change of changes) {
    const current = byStock.get(change.stockCode) || {
      stockCode: change.stockCode,
      stockName: change.stockName,
      market: change.market,
      industry: normalizeIndustry(change.industry),
      holdingFunds: 0,
      counts: { new: 0, increase: 0, decrease: 0, exit: 0 },
      active: 0,
      netWeightChange: 0,
      currentMarketValue: 0,
      previousMarketValue: 0,
      netMarketValueChange: 0,
      disclosureDates: [],
      latestDisclosureDate: null,
      details: []
    };
    if (Number(change.currentWeight || 0) > 0) {
      current.holdingFunds += 1;
    }
    if (change.currentAsOfDate && !current.disclosureDates.includes(change.currentAsOfDate)) {
      current.disclosureDates.push(change.currentAsOfDate);
      current.disclosureDates.sort();
      current.latestDisclosureDate = current.disclosureDates.at(-1);
    }
    if (change.action === "unchanged") {
      byStock.set(change.stockCode, current);
      continue;
    }
    current.counts[change.action] = (current.counts[change.action] || 0) + 1;
    current.active += 1;
    current.netWeightChange = round(current.netWeightChange + change.weightChange, 2);
    current.currentMarketValue = round(current.currentMarketValue + change.currentMarketValue, 2);
    current.previousMarketValue = round(current.previousMarketValue + change.previousMarketValue, 2);
    current.netMarketValueChange = round(current.netMarketValueChange + change.marketValueChange, 2);
    current.details.push(change);
    byStock.set(change.stockCode, current);
  }

  return [...byStock.values()]
    .filter((item) => item.active > 0)
    .map((item) => ({
      ...item,
      details: item.details.sort((a, b) => actionSort(a.action) - actionSort(b.action) || Math.abs(b.weightChange) - Math.abs(a.weightChange))
    }))
    .sort(stockLensSorter);
}

function summarizeStockLens(items) {
  return items.reduce((summary, item) => {
    for (const action of stockLensActions) {
      summary[action] += item.counts[action] || 0;
    }
    return summary;
  }, { new: 0, increase: 0, decrease: 0, exit: 0 });
}

function buildStockTagFilterOptions(items) {
  const buckets = {
    ownership: new Map(),
    industry: new Map(),
    concept: new Map()
  };
  for (const item of items) {
    const insight = state.stockInsights[stockInsightKey(item)];
    const ownership = getStockOwnership(item, insight).label || "无";
    addStockTagOption(buckets.ownership, ownership);

    const industry = stockIndustryFilterValue(item, insight);
    if (industry) addStockTagOption(buckets.industry, industry);

    for (const concept of stockConceptFilterValues(item, insight)) {
      addStockTagOption(buckets.concept, concept);
    }
  }

  return Object.fromEntries(Object.entries(buckets).map(([key, bucket]) => [
    key,
    [...bucket.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"))
  ]));
}

function addStockTagOption(bucket, value) {
  const label = String(value || "").trim();
  if (!label) return;
  const option = bucket.get(label) || { value: label, label, count: 0 };
  option.count += 1;
  bucket.set(label, option);
}

function filterStockLensItems(items) {
  return items
    .filter((item) => state.stockLensFilter === "all" || (item.counts[state.stockLensFilter] || 0) > 0)
    .filter(stockTagFilterMatches)
    .filter(stockRangeFilterMatches)
    .sort(stockLensSorter);
}

function resetStockLensResultsView() {
  const allItems = buildStockLensItems();
  const items = filterStockLensItems(allItems);
  state.selectedStock = (items[0] || allItems[0])?.stockCode || null;
  state.stockActionFilter = state.stockLensFilter === "all" ? "all" : state.stockLensFilter;
  resetScrollRegion("stock-list");
  resetScrollRegion("stock-detail");
  requestSelectedStockReveal();
}

function stockRangeFilterMatches(item) {
  for (const [action] of stockRangeFilterActions) {
    const filter = state.stockRangeFilters[action] || {};
    const operator = filter.operator;
    const value = Number(filter.value);
    if (!isStockRangeFilterActive(filter)) continue;
    const count = Number(item.counts[action] || 0);
    if (operator === "lt" && !(count < value)) return false;
    if (operator === "lte" && !(count <= value)) return false;
    if (operator === "eq" && count !== value) return false;
    if (operator === "gte" && !(count >= value)) return false;
    if (operator === "gt" && !(count > value)) return false;
  }
  const returnDirection = state.stockRangeFilters.returnDirection || "";
  if (returnDirection) {
    const returnPct = stockDisclosureReturnPct(item);
    if (!Number.isFinite(returnPct)) return false;
    if (returnDirection === "positive" && !(returnPct > 0)) return false;
    if (returnDirection === "negative" && !(returnPct < 0)) return false;
  }
  return true;
}

function hasActiveStockLensFilters() {
  return state.stockLensFilter !== "all" || activeStockTagFilterCount() > 0 || activeStockRangeFilterCount() > 0;
}

function stockTagFilterMatches(item) {
  return stockTagFilterGroups.every(([group]) => {
    const selected = state.stockTagFilters[group] || [];
    if (!selected.length) return true;
    const values = stockTagValuesForItem(item, group);
    return selected.some((value) => values.has(value));
  });
}

function stockTagValuesForItem(item, group) {
  const insight = state.stockInsights[stockInsightKey(item)];
  if (group === "ownership") return new Set([getStockOwnership(item, insight).label || "无"]);
  if (group === "industry") {
    const industry = stockIndustryFilterValue(item, insight);
    return new Set(industry ? [industry] : []);
  }
  if (group === "concept") return new Set(stockConceptFilterValues(item, insight));
  return new Set();
}

function stockConceptFilterValues(item, insight = null) {
  const industry = normalizeIndustry(item.industry);
  const concepts = coreConcepts(insight?.concepts || [], industry);
  return industry ? concepts : concepts.slice(1);
}

function stockIndustryFilterValue(item, insight = null) {
  const industry = normalizeIndustry(item.industry);
  if (industry) return industry;
  return coreConcepts(insight?.concepts || [], industry)[0] || "";
}

function activeStockTagFilterCount(filters = state.stockTagFilters) {
  return stockTagFilterGroups.reduce((total, [group]) => total + (filters[group] || []).length, 0);
}

function emptyStockTagFilters() {
  return Object.fromEntries(stockTagFilterGroups.map(([group]) => [group, []]));
}

function cloneStockTagFilters(filters = {}) {
  return Object.fromEntries(stockTagFilterGroups.map(([group]) => [
    group,
    normalizeStockTagFilterValues(filters[group])
  ]));
}

function normalizeStockTagFilterValues(values) {
  const list = Array.isArray(values) ? values : [];
  return [...new Set(list.map((value) => String(value || "").trim()).filter(Boolean))];
}

function setStockTagFilterOption(group, value, checked) {
  if (!stockTagFilterGroups.some(([key]) => key === group)) return;
  const normalized = String(value || "").trim();
  if (!normalized) return;
  const selected = new Set(state.stockTagDraftFilters[group] || []);
  if (checked) selected.add(normalized);
  else selected.delete(normalized);
  state.stockTagDraftFilters = {
    ...state.stockTagDraftFilters,
    [group]: [...selected]
  };
}

function activeStockRangeFilterCount() {
  const countFilters = stockRangeFilterActions.reduce((total, [action]) => {
    const filter = state.stockRangeFilters[action] || {};
    return total + (isStockRangeFilterActive(filter) ? 1 : 0);
  }, 0);
  return countFilters + (state.stockRangeFilters.returnDirection ? 1 : 0);
}

function isStockRangeFilterActive(filter) {
  return Boolean(filter?.operator && String(filter.value ?? "").trim() !== "" && Number.isFinite(Number(filter.value)));
}

function emptyStockRangeFilters() {
  return {
    ...Object.fromEntries(stockRangeFilterActions.map(([action]) => [action, { operator: "", value: "" }])),
    returnDirection: ""
  };
}

function cloneStockRangeFilters(filters = {}) {
  return {
    ...Object.fromEntries(stockRangeFilterActions.map(([action]) => [
      action,
      {
        operator: filters[action]?.operator || "",
        value: filters[action]?.value || ""
      }
    ])),
    returnDirection: normalizeStockReturnDirection(filters.returnDirection)
  };
}

function setStockRangeFilterField(action, field, value) {
  if (!stockRangeFilterActions.some(([key]) => key === action)) return;
  state.stockRangeDraftFilters = {
    ...state.stockRangeDraftFilters,
    [action]: {
      ...(state.stockRangeDraftFilters[action] || { operator: "", value: "" }),
      [field]: field === "value" ? normalizeStockRangeValue(value) : value
    }
  };
}

function setStockReturnDirectionFilter(value) {
  state.stockRangeDraftFilters = {
    ...state.stockRangeDraftFilters,
    returnDirection: normalizeStockReturnDirection(value)
  };
}

function normalizeStockReturnDirection(value) {
  return stockReturnDirectionOptions.some(([optionValue]) => optionValue === value) ? value : "";
}

function normalizeStockRangeValue(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const number = Math.max(0, Math.floor(Number(text)));
  return Number.isFinite(number) ? String(number) : "";
}

function stockDisclosureReturnPct(item) {
  const result = getDisclosureReturn(state.stockInsights[stockInsightKey(item)], item.latestDisclosureDate);
  const value = Number(result?.returnPct);
  return Number.isFinite(value) ? value : null;
}

function stockLensSorter(a, b) {
  const direction = state.stockSortDirection === "asc" ? 1 : -1;
  const key = state.stockSortKey;
  const valueOf = (item) => {
    if (key === "stockName") return item.stockName;
    if (key === "holdingFunds") return item.holdingFunds;
    if (stockLensActions.includes(key)) return item.counts[key] || 0;
    if (key === "netWeightChange") return item.netWeightChange;
    if (key === "currentMarketValue") return item.currentMarketValue;
    if (key === "netMarketValueChange") return item.netMarketValueChange;
    return item.active;
  };
  const av = valueOf(a);
  const bv = valueOf(b);
  if (typeof av === "string") {
    return av.localeCompare(bv, "zh-CN") * direction;
  }
  return (av - bv) * direction || b.active - a.active || Math.abs(b.netWeightChange) - Math.abs(a.netWeightChange);
}

function getStockOwnership(item, insight = null) {
  if (insight?.ownership) {
    return normalizeOwnershipMeta(insight.ownership);
  }
  return stockOwnershipMap[item.stockCode] || {
    stateOwned: false,
    label: "无",
    detail: item.market === "HK" ? "港股实控人数据待同步" : "控制人数据待同步",
    ownershipType: "无"
  };
}

function normalizeOwnershipMeta(meta = {}) {
  const validLabels = new Set(["地方政府", "地方国资委", "国资委", "无"]);
  if (validLabels.has(meta.label)) return meta;
  if (meta.label === "待核验") {
    return { ...meta, stateOwned: false, label: "无", ownershipType: "无" };
  }
  if (meta.label === "非国资控股" || meta.stateOwned === false) {
    return { ...meta, stateOwned: false, label: "无", ownershipType: "无" };
  }
  if (meta.label === "国资控股" || meta.stateOwned === true) {
    const label = classifyOwnershipLabel(meta.detail);
    return { ...meta, stateOwned: label !== "无", label, ownershipType: label };
  }
  return meta;
}

function classifyOwnershipLabel(text) {
  const value = String(text || "");
  if (/无实际控制人|无控股股东|自然人|公众公司/.test(value)) return "无";
  if (/国务院|中央|财政部|中央汇金|全国社会保障基金|国家能源|国家电网|中国烟草|中国海洋石油|中国石油|中国石化|中国移动|中国联通|中国电信|中国中信|招商局集团|华润集团|保利集团|中国兵器|中国电子|中国建材|央企/.test(value)) {
    return "国资委";
  }
  if (/国资委|国有资产监督管理委员会|国有资产管理委员会|国有资产经营|国有资本运营|国有资本投资|地方国资/.test(value)) {
    return "地方国资委";
  }
  if (/人民政府|财政厅|财政局|地方政府/.test(value)) return "地方政府";
  return "国资委";
}

function ownershipMeta(label, detail = "") {
  return {
    stateOwned: label !== "无",
    label,
    detail,
    ownershipType: label
  };
}

function normalizeIndustry(industry) {
  const value = String(industry || "").trim();
  return value && value !== "未分类" && value !== "行业待补充" ? value : "";
}

function actionSort(action) {
  return { new: 0, increase: 1, decrease: 2, exit: 3, unchanged: 4 }[action] ?? 9;
}

function kpi(label, value, helper) {
  return `<div class="kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong><small>${escapeHtml(helper)}</small></div>`;
}

function stat(label, value) {
  return `<div class="stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;
}

function pipelineStep(title, body) {
  return `<div class="pipeline-step"><strong>${escapeHtml(title)}</strong><span class="muted">${escapeHtml(body)}</span></div>`;
}

function envItem(key, value) {
  return `<div class="env-item"><span>${escapeHtml(key)}</span><span>${escapeHtml(value)}</span></div>`;
}

function matrixRow(label, owner, admin, analyst, viewer) {
  return [label, owner, admin, analyst, viewer].map((item, index) => {
    if (index === 0) return `<div>${escapeHtml(item)}</div>`;
    return `<div>${item ? "允许" : "拒绝"}</div>`;
  }).join("");
}

function actionTitle(action) {
  if (action === "all") return "全部操作基金";
  return `${stockActionLabel(action)}基金明细`;
}

function stockActionLabel(action) {
  return {
    new: "新增",
    increase: "增持",
    decrease: "减持",
    exit: "退出",
    unchanged: "持平"
  }[action] || "全部";
}

function levelText(level) {
  return { high: "高", medium: "中", low: "低" }[level] || level;
}

function signed(value) {
  const numeric = Number(value || 0);
  return `${numeric > 0 ? "+" : ""}${numeric.toFixed(2)}`;
}

function trendClass(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric === 0) return "";
  return numeric > 0 ? "up-text" : "down-text";
}

function formatPercent(value) {
  return `${Number(value || 0).toFixed(2)}%`;
}

function formatNullablePercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return `${signed(value)}%`;
}

function formatYi(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return `${Number(value).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}亿元`;
}

function formatQuotePrice(value, currency) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return `${Number(value).toLocaleString("zh-CN", { maximumFractionDigits: 3 })}${priceUnit(currency)}`;
}

function formatLargeQuoteAmount(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  const numeric = Number(value);
  const abs = Math.abs(numeric);
  const sign = numeric < 0 ? "-" : "";
  if (abs >= 1_000_000_000_000) {
    return `${sign}${(abs / 1_000_000_000_000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}万亿`;
  }
  if (abs >= 100_000_000) {
    return `${sign}${(abs / 100_000_000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}亿`;
  }
  if (abs >= 10_000) {
    return `${sign}${(abs / 10_000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}万`;
  }
  return `${sign}${abs.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;
}

function formatRatio(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return `${Number(value).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}倍`;
}

function managerAnnualReturnFromProfile(profile) {
  if (!profile?.loaded || profile.error) return { value: null };
  const currentTeam = profile.managerChanges?.find((item) => item.endDate === "至今") || profile.managerChanges?.[0];
  const value = averageAnnualReturnPct(currentTeam?.returnPct, currentTeam?.startDate, currentTeam?.tenure);
  return {
    value,
    tenure: currentTeam?.tenure || "",
    source: Number.isFinite(value) ? `任职回报 ${formatNullablePercent(currentTeam.returnPct)}` : ""
  };
}

function averageAnnualReturnPct(returnPct, startDate, tenureText) {
  const totalReturn = Number(returnPct);
  if (!Number.isFinite(totalReturn)) return null;
  const days = parseTenureDays(tenureText) || daysSince(startDate);
  if (!Number.isFinite(days) || days <= 0) return null;
  return round(totalReturn / (days / 365), 2);
}

function parseTenureDays(value) {
  const text = String(value || "");
  if (!text) return 0;
  const years = Number(text.match(/(\d+)\s*年/)?.[1] || 0);
  const days = Number(text.match(/(\d+)\s*天/)?.[1] || 0);
  return years * 365 + days;
}

function daysSince(value) {
  if (!value) return 0;
  const start = new Date(`${value}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 0;
  return Math.max(1, Math.floor((Date.now() - start.getTime()) / 86400000));
}

function disclosurePeriodText(period) {
  const value = String(period || "").trim();
  if (!value) return "-";
  if (value === "最新披露") return value;
  if (/(一季报|中期报|三季报|年报)$/.test(value)) return value;
  const type = disclosureReportType(value);
  return type ? `${value} ${type}` : value;
}

function disclosureReportType(value) {
  const text = String(value || "").trim();
  const quarter = Number(text.match(/Q([1-4])$/i)?.[1] || 0);
  const labels = { 1: "一季报", 2: "中期报", 3: "三季报", 4: "年报" };
  if (quarter) return labels[quarter] || "";

  const month = Number(text.match(/^\d{4}-(\d{1,2})-/)?.[1] || 0);
  if (month) return labels[Math.max(1, Math.min(4, Math.ceil(month / 3)))] || "";

  if (/中期|半年|半年度/.test(text)) return "中期报";
  if (/年报|年度/.test(text)) return "年报";
  if (/一季/.test(text)) return "一季报";
  if (/三季/.test(text)) return "三季报";
  return "";
}

function priceUnit(currency) {
  return currency === "HKD" ? "港元" : currency === "CNY" ? "元" : "";
}

function currencyLabel(currency) {
  return currency === "HKD" ? "港元" : currency === "CNY" ? "人民币" : "";
}

function fundAgeText(value) {
  if (!value) return "";
  const start = new Date(`${value}T00:00:00`);
  if (Number.isNaN(start.getTime())) return "";
  const days = Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000));
  const years = Math.floor(days / 365);
  const restDays = days % 365;
  return years ? `${years}年又${restDays}天` : `${days}天`;
}

function compactFeeText(value = "") {
  const text = String(value || "").replace(/天天基金优惠费率：/g, "优惠 ");
  return shortText(text || "-", 34);
}

function shortText(value = "", max = 120) {
  const text = String(value || "").trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function getDisclosureReturn(insight, date) {
  if (!date || !insight?.disclosureReturns) return null;
  return insight.disclosureReturns[date] || null;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

function formatMoneyWan(value) {
  const numeric = Number(value || 0);
  const abs = Math.abs(numeric);
  const formatted = abs >= 10000
    ? `${Number(abs / 10000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}亿`
    : `${abs.toLocaleString("zh-CN", { maximumFractionDigits: abs >= 100 ? 0 : 2 })}万`;
  return `${numeric < 0 ? "-" : ""}${formatted}`;
}

function signedMoneyWan(value) {
  const numeric = Number(value || 0);
  return `${numeric > 0 ? "+" : numeric < 0 ? "-" : ""}${formatMoneyWan(Math.abs(numeric))}`;
}

function round(value, digits = 2) {
  return Number(Number(value || 0).toFixed(digits));
}

function formatDateTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[char]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function icon(name) {
  const paths = {
    chart: `<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-7"/>`,
    target: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>`,
    swap: `<path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/>`,
    stocks: `<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15l3-3 3 2 5-7"/><circle cx="8" cy="15" r="1"/><circle cx="11" cy="12" r="1"/><circle cx="14" cy="14" r="1"/><circle cx="19" cy="7" r="1"/>`,
    bell: `<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>`,
    users: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
    database: `<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/>`,
    archive: `<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>`,
    settings: `<path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-.4-1.1 1.7 1.7 0 0 0-1-.6 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.1-.4 1.7 1.7 0 0 0 .6-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3a2 2 0 1 1 4 0v.09c0 .42.15.8.4 1.1.26.3.6.5 1 .6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.1.4.3.74.6 1 .3.25.68.4 1.1.4H21a2 2 0 1 1 0 4h-.09c-.42 0-.8.15-1.1.4-.3.26-.5.6-.6 1Z"/>`,
    plus: `<path d="M12 5v14"/><path d="M5 12h14"/>`,
    refresh: `<path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M3 12A9 9 0 0 1 18.5 5.8"/><path d="M18 2v4h4"/><path d="M6 22v-4H2"/>`,
    trash: `<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>`,
    eye: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>`,
    tag: `<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.5"/>`,
    filter: `<path d="M4 5h16"/><path d="M7 12h10"/><path d="M10 19h4"/>`,
    file: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/>`,
    "log-out": `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>`,
    "log-in": `<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>`,
    sparkles: `<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3Z"/><path d="M19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z"/><path d="M5 14l.7 1.6L7.3 16.3l-1.6.7L5 18.6 4.3 17l-1.6-.7 1.6-.7L5 14Z"/>`,
    save: `<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>`,
    "chevron-up": `<path d="m18 15-6-6-6 6"/>`,
    "chevron-down": `<path d="m6 9 6 6 6-6"/>`
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.chart}</svg>`;
}
