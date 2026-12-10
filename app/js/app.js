/* AuthKeeper demo UI. Records are fictional. Drafts are on-device templates. */
(function () {
  "use strict";

  var state = AK.load();
  var session = { q: "", payer: "all", status: "all", sort: "urgency", packetQuery: "" };
  var modalHandler = null;
  var lastView = "";
  var routeView = "dashboard";
  var titles = {
    dashboard: "Dashboard",
    authorizations: "Authorizations",
    pipeline: "Re-auth pipeline",
    packets: "Packet checklist",
    payers: "Payer rules",
    reminders: "Reminders",
    settings: "Settings"
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseRoute() {
    var raw = (location.hash || "#dashboard").replace(/^#/, "");
    var parts = raw.split("/").filter(Boolean);
    var view = parts[0] || "dashboard";
    if (!titles[view]) view = "dashboard";
    return { view: view, parts: parts };
  }

  function syncFromHash() {
    var route = parseRoute();
    if (route.view !== "authorizations") return;
    var preset = route.parts[1];
    if (preset === "expiring" || preset === "atrisk" || preset === "expired" || preset === "ontrack") session.status = preset;
    else if (preset !== "client") session.status = "all";
  }

  function drawerClientId() {
    var route = parseRoute();
    if (route.view === "authorizations" && route.parts[1] === "client") return route.parts[2] || "";
    return "";
  }

  function authHash() {
    if (session.status && session.status !== "all") return "#authorizations/" + session.status;
    return "#authorizations";
  }

  function toast(message) {
    var el = document.getElementById("toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.classList.remove("show"); }, 3400);
  }

  function savedText() {
    if (!AK.storageOk()) return "Keeping changes in memory for this tab only";
    return "Saved on this device";
  }

  function leftLabel(days) {
    if (days > 1) return days + " days left";
    if (days === 1) return "1 day left";
    if (days === 0) return "Ends today";
    if (days === -1) return "Ended yesterday";
    return "Ended " + Math.abs(days) + " days ago";
  }

  function whenHtml(days) {
    var n = Math.abs(days);
    var word = days < 0 ? "ago" : "left";
    return "<strong>" + n + "d</strong><span>" + word + "</span>";
  }

  function rangeText(client) {
    return AK.formatDate(AK.atOffset(client.startOffset)) + " – " + AK.formatDate(AK.atOffset(client.endOffset));
  }

  function barHtml(projection, scheduled) {
    var auth = projection.authorized || 1;
    var usedPct = Math.max(0, Math.min(100, (projection.used / auth) * 100));
    var schedPct = Math.max(0, Math.min(100 - usedPct, (scheduled / auth) * 100));
    var length = projection.daysElapsed + Math.max(projection.daysRemaining, 0);
    var tick = length ? Math.max(0, Math.min(100, (projection.daysElapsed / length) * 100)) : 0;
    if (projection.daysRemaining < 0) tick = 100;
    var over = projection.daysRemaining >= 0 && projection.used + scheduled > projection.authorized;
    return (
      '<div class="bar" aria-hidden="true">' +
        '<span class="bar-used' + (projection.used > projection.authorized ? " is-over" : "") + '" style="width:' + usedPct.toFixed(1) + '%"></span>' +
        '<span class="bar-sched" style="width:' + schedPct.toFixed(1) + '%"></span>' +
        '<span class="bar-tick" style="left:' + tick.toFixed(1) + '%"></span>' +
      "</div>" +
      '<p class="pace pace-' + esc(projection.pace) + '">' + esc(projection.message) + "</p>" +
      (over ? '<p class="pace pace-fast">Scheduled hours run past what is authorized.</p>' : "")
    );
  }

  function hoursHtml(view) {
    return (
      '<ul class="hour-list">' +
        "<li><span>Authorized</span><strong>" + view.authorized + "h</strong></li>" +
        "<li><span>Scheduled</span><strong>" + view.scheduled + "h</strong></li>" +
        "<li><span>Used</span><strong>" + view.used + "h</strong></li>" +
      "</ul>"
    );
  }

  function codesHtml(client) {
    var full = client.services.map(function (service) {
      return service.code + " " + (AK.SERVICE_NAMES[service.code] || "");
    }).join(", ");
    return (
      '<div class="codes"><span class="visually-hidden">' + esc(full) + "</span>" +
      client.services.map(function (service) {
        return '<span class="chip chip-code">' + esc(service.code) + "</span>";
      }).join("") +
      "</div>"
    );
  }

  function chipsHtml(client) {
    return '<div class="chips">' + AK.statusChips(client).map(function (chip) {
      return '<span class="chip chip-' + esc(chip.key) + '">' + esc(chip.label) + "</span>";
    }).join("") + "</div>";
  }

  function stageOptions(selected) {
    return AK.STAGES.map(function (stage) {
      return '<option value="' + stage.id + '"' + (stage.id === selected ? " selected" : "") + ">" + esc(stage.label) + "</option>";
    }).join("");
  }

  function legendHtml() {
    return '<p class="legend"><span><i class="swatch used"></i>Used</span><span><i class="swatch sched"></i>Scheduled</span><span><i class="swatch tick"></i>Even pace today</span></p>';
  }

  function attentionRows() {
    return state.clients.map(function (client) {
      return { client: client, concern: AK.concern(state, client) };
    }).filter(function (row) {
      return row.concern.tone !== "ok";
    }).sort(function (a, b) {
      return b.concern.score - a.concern.score;
    });
  }

  function renderDashboard() {
    var counts = AK.kpis(state);
    var rows = attentionRows();
    var shown = rows;
    var stages = AK.STAGES.map(function (stage) {
      var n = state.clients.filter(function (client) { return client.stage === stage.id; }).length;
      return "<li><a href=\"#pipeline\">" + esc(stage.label) + "</a><span>" + n + "</span></li>";
    }).join("");
    var lead = state.clients.filter(function (client) {
      var payer = AK.payerById(state, client.payerId);
      return (client.stage === "not_started" || client.stage === "collecting") && client.endOffset <= payer.leadDays + state.clinic.reminderLeadDays;
    }).sort(function (a, b) { return a.endOffset - b.endOffset; }).slice(0, 4);
    var leadHtml = lead.length ? lead.map(function (client) {
      var payer = AK.payerById(state, client.payerId);
      return "<li><a href=\"#packets/" + esc(client.id) + "\">" + esc(client.name) + "</a><span>" + esc(leftLabel(client.endOffset)) + " · " + esc(payer.name) + "</span></li>";
    }).join("") : "<li><span>No one is inside a payer lead-time window.</span></li>";
    var list = shown.length ? shown.map(function (row) {
      var client = row.client;
      var payer = row.concern.payer;
      return (
        '<article class="attn tone-' + esc(row.concern.tone) + '">' +
          '<div class="attn-when">' + whenHtml(client.endOffset) + "</div>" +
          "<div><h3>" + esc(client.name) + "</h3>" +
            '<p class="attn-title">' + esc(row.concern.title) + "</p>" +
            "<p>" + esc(row.concern.detail) + "</p>" +
            '<p class="meta">' + esc(payer.name) + " · " + esc(AK.stageLabel(client.stage)) + "</p></div>" +
          '<div class="attn-actions">' +
            '<a class="btn btn-small btn-primary" href="#packets/' + esc(client.id) + '">Packet</a>' +
            '<a class="btn btn-small btn-ghost" href="#authorizations/client/' + esc(client.id) + '">Hours</a>' +
          "</div></article>"
      );
    }).join("") : '<div class="empty"><h2>Nothing needs a person right now</h2><p>Move a sample packet or reset the data if you want the starter crises back.</p></div>';
    return (
      '<div class="kpis">' +
        '<a class="kpi" href="#authorizations"><b>' + counts.active + '</b><span>Active authorizations</span><small>In effect today</small></a>' +
        '<a class="kpi" href="#authorizations/expiring"><b>' + counts.expiring + '</b><span>Expiring in 30 days</span><small>End date inside a month</small></a>' +
        '<a class="kpi" href="#authorizations/atrisk"><b>' + counts.risk + '</b><span>At-risk utilization</span><small>Early burnout or hours left idle</small></a>' +
        '<a class="kpi" href="#pipeline"><b>' + counts.ready + '</b><span>Packets ready</span><small>Marked ready to submit</small></a>' +
      "</div>" +
      '<p class="fine">At risk means an active authorization is on pace to run out at least a week early, is already over, or is projected to leave at least 15 hours unused. Dates are counted from today.</p>' +
      '<div class="dash-grid"><section class="panel"><div class="panel-head"><h2>Attention needed</h2><a href="#authorizations">All authorizations</a></div>' +
        "<p class=\"fine\">Sorted by urgency. " + rows.length + (rows.length === 1 ? " client needs" : " clients need") + " a person.</p>" + list +
      "</section><div>" +
        '<section class="panel"><h2>Pipeline</h2><ul class="stack-list">' + stages + "</ul></section>" +
        '<section class="panel" style="margin-top:12px"><h2>Inside a lead-time window</h2><ul class="stack-list">' + leadHtml + "</ul></section>" +
      "</div></div>"
    );
  }

  function filteredClients() {
    var q = session.q.trim().toLowerCase();
    var list = state.clients.filter(function (client) {
      var payer = AK.payerById(state, client.payerId);
      var view = AK.viewClient(client);
      if (session.payer !== "all" && client.payerId !== session.payer) return false;
      if (session.status === "expiring" && !(view.timeline.phase === "active" && client.endOffset <= 30)) return false;
      if (session.status === "atrisk" && !(view.timeline.phase === "active" && AK.isAtRisk(view.overall))) return false;
      if (session.status === "expired" && view.timeline.phase !== "expired") return false;
      if (session.status === "ontrack" && !(view.timeline.phase === "active" && client.endOffset > 30 && !AK.isAtRisk(view.overall))) return false;
      if (!q) return true;
      var blob = [
        client.name,
        payer.name,
        client.diagnosis,
        client.bcba,
        client.services.map(function (service) { return service.code + " " + (AK.SERVICE_NAMES[service.code] || ""); }).join(" ")
      ].join(" ").toLowerCase();
      return blob.indexOf(q) !== -1;
    });
    list.sort(function (a, b) {
      if (session.sort === "name") return a.name.localeCompare(b.name);
      if (session.sort === "end") return a.endOffset - b.endOffset || a.name.localeCompare(b.name);
      if (session.sort === "used") {
        var left = AK.viewClient(a);
        var right = AK.viewClient(b);
        var pa = left.authorized ? left.used / left.authorized : 0;
        var pb = right.authorized ? right.used / right.authorized : 0;
        return pb - pa;
      }
      return AK.concern(state, b).score - AK.concern(state, a).score;
    });
    return list;
  }

  function renderAuthorizations() {
    var payers = state.payers.map(function (payer) {
      return '<option value="' + esc(payer.id) + '"' + (session.payer === payer.id ? " selected" : "") + ">" + esc(payer.name) + "</option>";
    }).join("");
    var statuses = [
      ["all", "All statuses"],
      ["expiring", "Expiring in 30 days"],
      ["atrisk", "At-risk utilization"],
      ["expired", "Expired"],
      ["ontrack", "On track"]
    ].map(function (pair) {
      return '<option value="' + pair[0] + '"' + (session.status === pair[0] ? " selected" : "") + ">" + pair[1] + "</option>";
    }).join("");
    var sorts = [
      ["urgency", "Urgency"],
      ["end", "End date"],
      ["name", "Client name"],
      ["used", "Percent used"]
    ].map(function (pair) {
      return '<option value="' + pair[0] + '"' + (session.sort === pair[0] ? " selected" : "") + ">" + pair[1] + "</option>";
    }).join("");
    var rows = filteredClients();
    var body = rows.length ? rows.map(function (client) {
      var view = AK.viewClient(client);
      var payer = AK.payerById(state, client.payerId);
      return (
        '<article class="auth-row">' +
          '<div data-label="Client"><div class="who"><a href="#authorizations/client/' + esc(client.id) + '">' + esc(client.name) + "</a>" +
            '<span class="muted">Age ' + esc(client.age) + " · " + esc(client.setting) + "</span>" +
            '<span class="muted">' + esc(AK.stageLabel(client.stage)) + "</span></div></div>" +
          '<div data-label="Payer">' + esc(payer.name) + "</div>" +
          '<div data-label="Services">' + codesHtml(client) + "</div>" +
          '<div data-label="Hours">' + hoursHtml(view) + "</div>" +
          '<div data-label="Dates"><div class="who"><span>' + esc(AK.formatDate(AK.atOffset(client.startOffset))) + "</span><span>" + esc(AK.formatDate(AK.atOffset(client.endOffset))) + '</span><span class="muted">' + esc(leftLabel(client.endOffset)) + "</span></div></div>" +
          '<div data-label="Utilization">' + barHtml(view.overall, view.scheduled) + "</div>" +
          '<div data-label="Status">' + chipsHtml(client) + '<a class="btn btn-small btn-ghost" style="margin-top:8px" href="#authorizations/client/' + esc(client.id) + '">Details</a></div>' +
        "</article>"
      );
    }).join("") : '<div class="empty"><h2>No authorizations match</h2><p>Try another payer, or clear the search.</p><button class="btn btn-primary" type="button" data-action="clear-filters">Clear filters</button></div>';
    return (
      '<div class="filters">' +
        '<label>Search<input id="auth-search" type="search" value="' + esc(session.q) + '" placeholder="Client, payer, or code" autocomplete="off"></label>' +
        '<label>Payer<select id="filter-payer"><option value="all"' + (session.payer === "all" ? " selected" : "") + ">All payers</option>" + payers + "</select></label>" +
        '<label>Status<select id="filter-status">' + statuses + "</select></label>" +
        '<label>Sort<select id="filter-sort">' + sorts + "</select></label>" +
      "</div>" +
      legendHtml() +
      '<p class="fine">Hours are the unit this desk uses. Many payers authorize 15-minute units (4 units = 1 hour). This demo does not bill.</p>' +
      '<div class="auth-scroll"><div class="auth-row auth-head" aria-hidden="true"><div>Client</div><div>Payer</div><div>Services</div><div>Hours</div><div>Dates</div><div>Utilization</div><div>Status</div></div>' +
      body + "</div>"
    );
  }

  function renderPipeline() {
    var columns = AK.STAGES.map(function (stage) {
      var cards = state.clients.filter(function (client) { return client.stage === stage.id; })
        .sort(function (a, b) { return a.endOffset - b.endOffset; });
      var inner = cards.length ? cards.map(function (client) {
        var payer = AK.payerById(state, client.payerId);
        var view = AK.viewClient(client);
        var hot = client.endOffset <= 14 ? " hot" : client.endOffset <= payer.leadDays + state.clinic.reminderLeadDays ? " warm" : "";
        return (
          '<article class="kanban-card" draggable="true" data-drag-client="' + esc(client.id) + '">' +
            '<div class="card-top"><h3><a href="#packets/' + esc(client.id) + '">' + esc(client.name) + "</a></h3>" +
            '<span class="days' + hot + '">' + esc(leftLabel(client.endOffset)) + "</span></div>" +
            '<p class="meta">' + esc(payer.name) + "</p>" +
            '<p class="pace pace-' + esc(view.overall.pace) + '">' + esc(view.overall.message) + "</p>" +
            '<label class="move"><span class="visually-hidden">Move ' + esc(client.name) + " to</span>" +
            '<select data-action="move-stage" data-client="' + esc(client.id) + '" aria-label="Move ' + esc(client.name) + '">' + stageOptions(client.stage) + "</select></label>" +
          "</article>"
        );
      }).join("") : '<p class="empty-col">No clients in this stage.</p>';
      return (
        '<section class="column col-' + esc(stage.id) + '" data-stage-col="' + esc(stage.id) + '">' +
          "<header><h2>" + esc(stage.label) + '</h2><span class="count">' + cards.length + "</span></header>" +
          inner +
        "</section>"
      );
    }).join("");
    return '<p class="fine">Drag a card to the next stage, or use the menu on the card. Approved and denied stay on this device. Nothing is filed with a payer.</p><div class="board"><div class="board-track">' + columns + "</div></div>";
  }

  function selectedPacketId() {
    var route = parseRoute();
    if (route.view === "packets" && route.parts[1] && AK.clientById(state, route.parts[1])) return route.parts[1];
    var ranked = attentionRows();
    if (ranked.length) return ranked[0].client.id;
    return state.clients[0] ? state.clients[0].id : "";
  }

  function draftBanner(draft, kind) {
    var atKey = kind === "summary" ? "summaryApprovedAt" : "letterApprovedAt";
    var byKey = kind === "summary" ? "summaryApprovedBy" : "letterApprovedBy";
    var textKey = kind === "summary" ? "summary" : "letter";
    var genKey = kind === "summary" ? "summaryGenerated" : "letterGenerated";
    if (!draft) return "";
    if (draft[atKey]) {
      return '<p class="banner" id="banner-' + kind + '">Approved by ' + esc(draft[byKey]) + " on " + esc(AK.formatDate(new Date(draft[atKey]))) + ". On this device only — nothing was sent.</p>";
    }
    if (draft[genKey] && draft[textKey] && draft[textKey] !== draft[genKey]) {
      return '<p class="banner" id="banner-' + kind + '">Edited after the template was inserted. Approve again when it is ready. Nothing is sent.</p>';
    }
    return '<p class="banner" id="banner-' + kind + '" hidden></p>';
  }

  function renderPackets() {
    var selected = selectedPacketId();
    var query = session.packetQuery.trim().toLowerCase();
    var list = state.clients.filter(function (client) {
      return !query || client.name.toLowerCase().indexOf(query) !== -1;
    }).sort(function (a, b) { return AK.concern(state, b).score - AK.concern(state, a).score; });
    var items = list.length ? list.map(function (client) {
      var payer = AK.payerById(state, client.payerId);
      var comp = AK.completeness(client, payer);
      return '<li><a class="' + (client.id === selected ? "active" : "") + '" href="#packets/' + esc(client.id) + '">' +
        esc(client.name) + "<small>" + comp.pct + "% · " + esc(leftLabel(client.endOffset)) + "</small></a></li>";
    }).join("") : "<li><span class=\"muted\">No client matches.</span></li>";
    var client = AK.clientById(state, selected);
    var detail = "";
    if (client) {
      var payer = AK.payerById(state, client.payerId);
      var comp = AK.completeness(client, payer);
      var draft = state.drafts[client.id] || {};
      var checks = comp.required.map(function (docId) {
        var id = "check-" + client.id + "-" + docId;
        return '<label class="checkline" for="' + esc(id) + '"><input id="' + esc(id) + '" type="checkbox" data-action="toggle-doc" data-client="' + esc(client.id) + '" data-doc="' + esc(docId) + '"' + (client.checks[docId] ? " checked" : "") + "><span>" + esc(AK.docLabel(docId)) + "</span></label>";
      }).join("");
      var missing = comp.missing.length
        ? "<ul class=\"missing\">" + comp.missing.map(function (docId) { return "<li>" + esc(AK.docLabel(docId)) + "</li>"; }).join("") + "</ul>"
        : "<p class=\"pace pace-ok\">Nothing missing for this payer's current list.</p>";
      var staff = state.clinic.staff.map(function (person) {
        return '<option value="' + esc(person.id) + '"' + (person.id === state.clinic.approverId ? " selected" : "") + ">" + esc(person.name) + " — " + esc(person.role) + "</option>";
      }).join("");
      var summaryApproved = Boolean(draft.summaryApprovedAt);
      var letterApproved = Boolean(draft.letterApprovedAt);
      detail = (
        '<section class="card">' +
          '<p class="eyebrow">Fictional sample client</p>' +
          "<h2>" + esc(client.name) + "</h2>" +
          '<p class="meta">Age ' + esc(client.age) + " · " + esc(client.setting) + " · " + esc(payer.name) + " · " + esc(client.diagnosis) + " · " + esc(leftLabel(client.endOffset)) + "</p>" +
          '<p class="pct">' + comp.pct + '%</p><div class="meter" aria-hidden="true"><span style="width:' + comp.pct + '%"></span></div>' +
          "<p class=\"fine\">" + comp.done + " of " + comp.total + " required items. " + esc(payer.name) + " sample lead time is " + esc(payer.leadDays) + " days. Stage: " + esc(AK.stageLabel(client.stage)) + ".</p>" +
          "<h3>Required for this payer</h3>" + (checks || "<p>No documents are required until you check some on the payer rules page.</p>") +
          "<h3 style=\"margin-top:16px\">Missing items</h3>" + missing +
          '<p class="fine"><a href="#authorizations/client/' + esc(client.id) + '">Open the hours detail</a></p>' +
        "</section>" +
        '<section class="draft-card"><div class="draft-head"><h2>Progress summary</h2><span class="demo-tag">AI draft (demo)</span></div>' +
          '<p class="fine">On-device template, not a live model. Edit it, then a person approves it. Nothing is sent to a payer or a family.</p>' +
          draftBanner(draft, "summary") +
          '<label class="visually-hidden" for="draft-summary">Progress summary draft</label>' +
          '<textarea id="draft-summary" data-action="draft-input" data-client="' + esc(client.id) + '" data-kind="summary" maxlength="8000">' + esc(draft.summary || "") + "</textarea>" +
          '<div class="actions"><button class="btn btn-ghost" type="button" data-action="generate" data-client="' + esc(client.id) + '" data-kind="summary">Generate progress summary</button>' +
          '<button class="btn btn-primary" type="button" id="approve-summary" data-action="approve" data-client="' + esc(client.id) + '" data-kind="summary"' + (!String(draft.summary || "").trim() || summaryApproved ? " disabled" : "") + ">Approve summary</button></div>" +
        "</section>" +
        '<section class="draft-card"><div class="draft-head"><h2>Reauth cover letter</h2><span class="demo-tag">AI draft (demo)</span></div>' +
          '<p class="fine">The same rule: a human approves the draft here. This demo never submits it.</p>' +
          draftBanner(draft, "letter") +
          '<label class="visually-hidden" for="draft-letter">Cover letter draft</label>' +
          '<textarea id="draft-letter" data-action="draft-input" data-client="' + esc(client.id) + '" data-kind="letter" maxlength="8000">' + esc(draft.letter || "") + "</textarea>" +
          '<div class="field" style="margin-top:10px"><span class="field-label">Approving as</span><select id="approver">' + staff + "</select></div>" +
          '<div class="actions"><button class="btn btn-ghost" type="button" data-action="generate" data-client="' + esc(client.id) + '" data-kind="letter">Generate cover letter</button>' +
          '<button class="btn btn-primary" type="button" id="approve-letter" data-action="approve" data-client="' + esc(client.id) + '" data-kind="letter"' + (!String(draft.letter || "").trim() || letterApproved ? " disabled" : "") + ">Approve letter</button></div>" +
        "</section>"
      );
    } else {
      detail = '<div class="empty"><h2>No client selected</h2><p>Reset sample data to restore the fictional roster.</p></div>';
    }
    return (
      '<div class="packet-layout"><aside class="packet-side"><label class="visually-hidden" for="packet-search">Find a client</label>' +
        '<input id="packet-search" type="search" value="' + esc(session.packetQuery) + '" placeholder="Find a client" autocomplete="off">' +
        '<ul class="plist">' + items + "</ul></aside><div>" + detail + "</div></div>"
    );
  }

  function renderPayers() {
    var cards = state.payers.map(function (payer) {
      var docs = AK.DOCS.map(function (doc) {
        var checked = payer.docs.indexOf(doc.id) !== -1;
        return '<label class="checkline"><input type="checkbox" data-action="payer-doc" data-id="' + esc(payer.id) + '" data-doc="' + esc(doc.id) + '"' + (checked ? " checked" : "") + "><span>" + esc(doc.label) + "</span></label>";
      }).join("");
      return (
        '<article class="payer-card"><div class="row-between"><h2 id="payer-heading-' + esc(payer.id) + '">' + esc(payer.name) + '</h2><span class="save-tag" id="save-' + esc(payer.id) + '"></span></div>' +
          '<p class="fine">Fictional payer. Edits drive reminders and the packet checklist. They are not an official policy.</p>' +
          '<div class="grid-2"><label class="field"><span>Display name</span><input class="payer-name" id="payer-name-' + esc(payer.id) + '" data-id="' + esc(payer.id) + '" maxlength="80" value="' + esc(payer.name) + '"></label>' +
          '<label class="field"><span>Lead time (days)</span><input class="payer-lead" id="payer-lead-' + esc(payer.id) + '" data-id="' + esc(payer.id) + '" type="number" min="0" max="180" value="' + esc(payer.leadDays) + '"></label></div>' +
          "<h3>Required documents</h3>" + docs +
          '<label class="field" style="margin-top:12px"><span>Notes</span><textarea class="payer-notes" id="payer-notes-' + esc(payer.id) + '" data-id="' + esc(payer.id) + '" maxlength="2000">' + esc(payer.notes) + "</textarea></label>" +
        "</article>"
      );
    }).join("");
    return '<p class="fine">Lead time is how many days before the end date this office wants the reauth started for that payer, plus the clinic buffer in Settings.</p>' + cards;
  }

  function relTime(entry) {
    if (typeof entry.offsetDays === "number") {
      if (entry.offsetDays === 0) return "Today";
      if (entry.offsetDays === -1) return "Yesterday";
      return Math.abs(entry.offsetDays) + " days ago";
    }
    var date = AK.activityTime(entry);
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var startThat = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    var diff = Math.round((startToday - startThat) / 86400000);
    var clock = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (diff === 0) return "Today, " + clock;
    if (diff === 1) return "Yesterday, " + clock;
    if (diff > 1 && diff < 14) return diff + " days ago";
    return AK.formatDate(date);
  }

  function renderReminders() {
    var reminders = AK.buildReminders(state);
    var open = [];
    var done = [];
    reminders.forEach(function (item) {
      if (state.doneReminders[item.id]) done.push(item);
      else open.push(item);
    });
    function row(item, isDone) {
      var client = AK.clientById(state, item.clientId);
      return (
        '<article class="reminder' + (isDone ? " done" : "") + '">' +
          '<label class="checkline" style="border:0;padding:0;flex:1"><input type="checkbox" data-action="toggle-reminder" data-id="' + esc(item.id) + '"' + (isDone ? " checked" : "") + ">" +
          "<span><strong>" + esc(item.text) + "</strong>" +
          (client ? '<span class="meta"> <a href="#packets/' + esc(client.id) + '">Open ' + esc(client.name) + "</a></span>" : "") +
          "</span></label></article>"
      );
    }
    var openHtml = open.length ? open.map(function (item) { return row(item, false); }).join("") : '<div class="empty"><h2>No open reminders</h2><p>Raise a payer lead time or the clinic buffer and this list fills in again.</p></div>';
    var doneHtml = done.length ? done.map(function (item) { return row(item, true); }).join("") : "";
    var activity = state.activity.slice().sort(function (a, b) { return AK.activityTime(b) - AK.activityTime(a); }).slice(0, 40);
    var feed = activity.length ? activity.map(function (entry) {
      return "<li><time>" + esc(relTime(entry)) + "</time>" + esc(entry.text) + "</li>";
    }).join("") : "<li>No activity yet.</li>";
    return (
      '<div class="remind-layout"><section class="panel"><h2>Staff reminders</h2>' +
        '<p class="fine">Generated from end dates, payer lead times, missing packet items, and hour projections. Checking one keeps it done on this device.</p>' +
        openHtml +
        (doneHtml ? "<h3 style=\"margin-top:16px\">Done</h3>" + doneHtml : "") +
      '</section><section class="panel"><h2>Activity</h2><ol class="activity">' + feed + "</ol></section></div>"
    );
  }

  function renderSettings() {
    var staff = state.clinic.staff.map(function (person) {
      return '<div class="staff-row"><div><strong>' + esc(person.name) + '</strong><div class="meta">' + esc(person.role) + "</div></div>" +
        '<button class="btn btn-small btn-ghost" type="button" data-action="remove-staff" data-id="' + esc(person.id) + '">Remove</button></div>';
    }).join("");
    var options = state.clinic.staff.map(function (person) {
      return '<option value="' + esc(person.id) + '"' + (person.id === state.clinic.approverId ? " selected" : "") + ">" + esc(person.name) + "</option>";
    }).join("");
    return (
      '<div class="settings-grid">' +
        '<section class="card"><h2>Clinic</h2><p class="fine">Shown on draft letters. This is still the fictional sample clinic.</p>' +
          '<label class="field"><span>Clinic name</span><input id="clinic-name" maxlength="80" value="' + esc(state.clinic.name) + '"></label>' +
          '<label class="field"><span>Reminder buffer (days)</span><input id="reminder-lead" type="number" min="0" max="90" value="' + esc(state.clinic.reminderLeadDays) + '"></label>' +
          '<p class="fine">Reminders start when days left are within the payer lead time plus this buffer. A 7-day buffer and a 21-day payer rule surfaces the task 28 days out.</p>' +
          '<label class="field"><span>Default approver</span><select id="approver">' + options + "</select></label>" +
          '<p class="save-tag" id="save-state">' + esc(savedText()) + "</p></section>" +
        '<section class="card"><h2>Staff</h2><p class="fine">The people who can be named when a draft is approved. Sample names only.</p>' + staff +
          '<form id="add-staff" class="add-staff"><label class="field"><span>Name</span><input id="staff-name" maxlength="80" required></label>' +
          '<label class="field"><span>Role</span><input id="staff-role" maxlength="80" required></label>' +
          '<button class="btn btn-primary" type="submit">Add staff</button></form></section>' +
        '<section class="card"><h2>Sample data</h2><p class="fine">Reset puts the fictional clients, payer rules, drafts, reminders, and activity log back to the starter set. The marketing-page waitlist is stored separately and is not erased.</p>' +
          '<button class="btn btn-danger" type="button" data-action="reset-ask">Reset sample data</button>' +
          '<p class="fine" style="margin-top:12px"><a href="../index.html">Marketing site</a> · <a href="../privacy.html">Privacy</a> · <a href="../terms.html">Terms</a></p></section>' +
      "</div>"
    );
  }

  function drawerHtml(client) {
    var payer = AK.payerById(state, client.payerId);
    var view = AK.viewClient(client);
    var comp = AK.completeness(client, payer);
    var lines = view.lines.map(function (line) {
      return (
        '<div class="service-block"><div class="row-between"><strong>' + esc(line.code) + " · " + esc(line.name) + "</strong><span>" + esc(line.used) + " / " + esc(line.authorized) + "h used</span></div>" +
          "<p class=\"meta\">" + esc(line.scheduled) + "h scheduled · " + esc(line.authorized * 4) + " authorized units at 15 minutes</p>" +
          barHtml(line.projection, line.scheduled) +
        "</div>"
      );
    }).join("");
    var weekly = view.overall.burnPerDay ? '<p class="fine">Recent pace is about ' + esc(Math.round(view.overall.burnPerDay * 70) / 10) + " hours per week across these codes.</p>" : "";
    return (
      '<p class="eyebrow">Fictional sample client</p><h2 id="drawer-title">' + esc(client.name) + "</h2>" +
      '<p class="meta">Age ' + esc(client.age) + " · " + esc(client.setting) + " · BCBA " + esc(client.bcba) + "</p>" +
      "<p>" + esc(payer.name) + " · diagnosis code " + esc(client.diagnosis) + "</p>" +
      '<p class="fine">' + esc(rangeText(client)) + " · " + esc(leftLabel(client.endOffset)) + "</p>" +
      chipsHtml(client) +
      "<h3 style=\"margin-top:16px\">All services</h3>" + hoursHtml(view) + barHtml(view.overall, view.scheduled) + weekly +
      lines +
      '<p class="fine">Packet is ' + comp.pct + "% complete (" + comp.done + " of " + comp.total + ").</p>" +
      '<label class="field"><span>Pipeline stage</span><select id="drawer-stage" data-action="move-stage" data-client="' + esc(client.id) + '">' + stageOptions(client.stage) + "</select></label>" +
      '<div class="actions"><a class="btn btn-primary" href="#packets/' + esc(client.id) + '">Open packet</a>' +
      '<button class="btn btn-ghost" type="button" data-action="close-drawer">Close</button></div>'
    );
  }

  function renderDrawer() {
    var drawer = document.getElementById("drawer");
    var wasOpen = drawer.classList.contains("open");
    var id = drawerClientId();
    var client = id ? AK.clientById(state, id) : null;
    if (!client) {
      drawer.classList.remove("open");
      drawer.setAttribute("aria-hidden", "true");
      document.getElementById("drawer-body").innerHTML = "";
      return;
    }
    document.getElementById("drawer-body").innerHTML = drawerHtml(client);
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    if (!wasOpen) document.getElementById("drawer-panel").focus();
  }

  var renderers = {
    dashboard: renderDashboard,
    authorizations: renderAuthorizations,
    pipeline: renderPipeline,
    packets: renderPackets,
    payers: renderPayers,
    reminders: renderReminders,
    settings: renderSettings
  };

  function paint(opts) {
    opts = opts || {};
    var focusId = null;
    var selection = null;
    var scrollY = window.scrollY;
    var board = document.querySelector(".board");
    var boardLeft = board ? board.scrollLeft : 0;
    var packetSide = document.querySelector(".packet-side");
    var packetTop = packetSide ? packetSide.scrollTop : 0;
    if (opts.keepScroll && document.activeElement && document.activeElement.id) {
      focusId = document.activeElement.id;
      if (typeof document.activeElement.selectionStart === "number") selection = document.activeElement.selectionStart;
    }
    var route = parseRoute();
    document.getElementById("view-title").textContent = titles[route.view];
    document.getElementById("clinic-name-label").textContent = state.clinic.name || "Clinic";
    document.title = titles[route.view] + " · AuthKeeper demo";
    var html;
    try {
      html = renderers[route.view]();
    } catch (err) {
      console.error(err);
      html = '<div class="empty"><h2>This view could not be drawn</h2><p>' + esc(err && err.message ? err.message : "Unknown error") + '</p><button class="btn btn-primary" type="button" data-action="reset-ask">Reset sample data</button></div>';
    }
    document.getElementById("main").innerHTML = html;
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === route.view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    renderDrawer();
    if (opts.keepScroll) {
      window.scrollTo(0, scrollY);
      var nextBoard = document.querySelector(".board");
      if (nextBoard) nextBoard.scrollLeft = boardLeft;
      var nextSide = document.querySelector(".packet-side");
      if (nextSide) nextSide.scrollTop = packetTop;
      if (focusId) {
        var el = document.getElementById(focusId);
        if (el && el.focus) {
          try { el.focus({ preventScroll: true }); } catch (err) { el.focus(); }
          if (selection != null && el.setSelectionRange) {
            try { el.setSelectionRange(selection, selection); } catch (err) { /* number inputs */ }
          }
        }
      }
    } else {
      window.scrollTo(0, 0);
    }
    if (lastView !== route.view) {
      document.getElementById("live").textContent = titles[route.view];
      lastView = route.view;
    }
  }

  function closeMenu() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("menu-btn").setAttribute("aria-expanded", "false");
    document.getElementById("scrim").hidden = true;
  }

  function closeModal() {
    document.getElementById("modal").hidden = true;
    modalHandler = null;
  }

  function openModal(opts) {
    var modal = document.getElementById("modal");
    document.getElementById("modal-title").textContent = opts.title;
    document.getElementById("modal-body").textContent = opts.body;
    var ok = document.getElementById("modal-ok");
    ok.textContent = opts.confirmLabel || "Confirm";
    ok.className = opts.danger ? "btn btn-danger" : "btn btn-primary";
    modalHandler = opts.onConfirm;
    modal.hidden = false;
    ok.focus();
  }

  function closeDrawer() {
    if (!drawerClientId()) return;
    location.hash = authHash();
  }

  function ensureDraft(id) {
    if (!state.drafts[id]) {
      state.drafts[id] = {
        summary: "",
        letter: "",
        summaryGenerated: "",
        letterGenerated: "",
        summaryApprovedAt: null,
        summaryApprovedBy: "",
        letterApprovedAt: null,
        letterApprovedBy: ""
      };
    }
    return state.drafts[id];
  }

  function moveClient(id, stage) {
    var client = AK.clientById(state, id);
    if (!client || !AK.STAGES.some(function (item) { return item.id === stage; }) || client.stage === stage) return;
    var from = AK.stageLabel(client.stage);
    client.stage = stage;
    AK.logActivity(state, "Moved " + client.name + " from " + from + " to " + AK.stageLabel(stage) + ".");
    AK.persist(state);
    toast(client.name + " is now " + AK.stageLabel(stage) + ".");
    paint({ keepScroll: true });
  }

  function applyGenerate(client, kind) {
    var draft = ensureDraft(client.id);
    var text = AK.makeDraft(state, client, kind);
    var label = kind === "summary" ? "progress summary" : "reauth cover letter";
    if (kind === "summary") {
      draft.summary = text;
      draft.summaryGenerated = text;
      draft.summaryApprovedAt = null;
      draft.summaryApprovedBy = "";
    } else {
      draft.letter = text;
      draft.letterGenerated = text;
      draft.letterApprovedAt = null;
      draft.letterApprovedBy = "";
    }
    AK.logActivity(state, "Generated an AI draft " + label + " for " + client.name + ". Demo template only — nothing was sent.");
    AK.persist(state);
    toast("AI draft (demo) inserted. Edit it before you approve.");
    paint({ keepScroll: true });
  }

  function startGenerate(clientId, kind) {
    var client = AK.clientById(state, clientId);
    if (!client) return;
    var draft = state.drafts[clientId] || {};
    var current = kind === "summary" ? draft.summary : draft.letter;
    var generated = kind === "summary" ? draft.summaryGenerated : draft.letterGenerated;
    if (current && current !== generated) {
      openModal({
        title: "Replace this draft?",
        body: "The current text is different from the last template. Replacing it keeps the edit only if you cancel.",
        confirmLabel: "Replace draft",
        onConfirm: function () { applyGenerate(client, kind); }
      });
      return;
    }
    applyGenerate(client, kind);
  }

  function approve(client, kind) {
    var draft = ensureDraft(client.id);
    var text = kind === "summary" ? draft.summary : draft.letter;
    if (!String(text || "").trim()) {
      toast("Write or generate a draft before approving it.");
      return;
    }
    var person = AK.approverName(state);
    var label = kind === "summary" ? "progress summary" : "reauth cover letter";
    if (kind === "summary") {
      draft.summaryApprovedAt = new Date().toISOString();
      draft.summaryApprovedBy = person.name;
    } else {
      draft.letterApprovedAt = new Date().toISOString();
      draft.letterApprovedBy = person.name;
    }
    AK.logActivity(state, person.name + " approved the AI draft " + label + " for " + client.name + ". Recorded on this device only — nothing was sent to a payer or a family.");
    AK.persist(state);
    toast("Approval saved on this device. Nothing was sent.");
    paint({ keepScroll: true });
  }

  function updateDraftChrome(kind) {
    var field = document.getElementById(kind === "summary" ? "draft-summary" : "draft-letter");
    if (!field) return;
    var client = AK.clientById(state, field.getAttribute("data-client"));
    if (!client) return;
    var draft = state.drafts[client.id];
    var approvedAt = draft[kind === "summary" ? "summaryApprovedAt" : "letterApprovedAt"];
    var by = draft[kind === "summary" ? "summaryApprovedBy" : "letterApprovedBy"];
    var generated = draft[kind === "summary" ? "summaryGenerated" : "letterGenerated"];
    var text = draft[kind === "summary" ? "summary" : "letter"];
    var banner = document.getElementById("banner-" + kind);
    var button = document.getElementById("approve-" + kind);
    if (!banner || !button) return;
    if (approvedAt) {
      banner.hidden = false;
      banner.textContent = "Approved by " + by + " on " + AK.formatDate(new Date(approvedAt)) + ". On this device only — nothing was sent.";
    } else if (text && text !== generated) {
      banner.hidden = false;
      banner.textContent = "Edited. Approve when a person has reviewed it. Nothing is sent.";
    } else {
      banner.hidden = true;
      banner.textContent = "";
    }
    button.disabled = !String(text || "").trim() || Boolean(approvedAt);
  }

  function onDraftInput(clientId, kind, value) {
    var draft = ensureDraft(clientId);
    var textKey = kind === "summary" ? "summary" : "letter";
    var atKey = kind === "summary" ? "summaryApprovedAt" : "letterApprovedAt";
    var byKey = kind === "summary" ? "summaryApprovedBy" : "letterApprovedBy";
    var genKey = kind === "summary" ? "summaryGenerated" : "letterGenerated";
    draft[textKey] = value.slice(0, 8000);
    if (draft[atKey] && draft[textKey] !== draft[genKey]) {
      draft[atKey] = null;
      draft[byKey] = "";
    }
    AK.persist(state);
    var mark = document.getElementById("save-state");
    if (mark) mark.textContent = savedText();
    updateDraftChrome(kind);
  }

  function askReset() {
    openModal({
      title: "Reset sample data?",
      body: "This replaces clients, payer edits, drafts, reminders, and the activity log with a fresh fictional sample. A waitlist signup on the marketing page is kept.",
      confirmLabel: "Reset sample data",
      danger: true,
      onConfirm: function () {
        state = AK.reset();
        session.q = "";
        session.payer = "all";
        session.status = "all";
        session.sort = "urgency";
        session.packetQuery = "";
        toast("Sample data reset on this device.");
        if ((location.hash || "#dashboard") !== "#dashboard") location.hash = "#dashboard";
        else paint({ keepScroll: false });
      }
    });
  }

  function addStaff(event) {
    event.preventDefault();
    var name = document.getElementById("staff-name").value.trim();
    var role = document.getElementById("staff-role").value.trim();
    if (name.length < 2 || role.length < 2) {
      toast("Enter a name and a role.");
      return;
    }
    state.clinic.staff.push({ id: "staff-" + Date.now().toString(36), name: name.slice(0, 80), role: role.slice(0, 80) });
    AK.logActivity(state, "Added " + name + " (" + role + ") to the sample staff list.");
    AK.persist(state);
    toast(name + " added on this device.");
    paint({ keepScroll: true });
  }

  function removeStaff(id) {
    if (state.clinic.staff.length <= 1) {
      toast("Keep at least one staff member so drafts have an approver.");
      return;
    }
    var person = null;
    state.clinic.staff = state.clinic.staff.filter(function (item) {
      if (item.id === id) person = item;
      return item.id !== id;
    });
    if (!person) return;
    if (state.clinic.approverId === id) state.clinic.approverId = state.clinic.staff[0].id;
    AK.logActivity(state, "Removed " + person.name + " from the sample staff list.");
    AK.persist(state);
    paint({ keepScroll: true });
  }

  document.addEventListener("click", function (event) {
    var el = event.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");
    if (action === "reset-ask") {
      event.preventDefault();
      askReset();
    } else if (action === "close-drawer") {
      event.preventDefault();
      closeDrawer();
    } else if (action === "close-menu") {
      closeMenu();
    } else if (action === "close-modal") {
      closeModal();
    } else if (action === "generate") {
      event.preventDefault();
      startGenerate(el.getAttribute("data-client"), el.getAttribute("data-kind"));
    } else if (action === "approve") {
      event.preventDefault();
      var client = AK.clientById(state, el.getAttribute("data-client"));
      if (client) approve(client, el.getAttribute("data-kind"));
    } else if (action === "clear-filters") {
      event.preventDefault();
      session.q = "";
      session.payer = "all";
      session.status = "all";
      session.sort = "urgency";
      if (location.hash.indexOf("#authorizations") === 0 && location.hash !== "#authorizations") location.hash = "#authorizations";
      else paint({ keepScroll: true });
    } else if (action === "remove-staff") {
      event.preventDefault();
      removeStaff(el.getAttribute("data-id"));
    }
  });

  document.addEventListener("change", function (event) {
    var target = event.target;
    if (target.id === "filter-payer") {
      session.payer = target.value;
      paint({ keepScroll: true });
    } else if (target.id === "filter-status") {
      session.status = target.value;
      var hash = target.value === "all" ? "#authorizations" : "#authorizations/" + target.value;
      if (location.hash !== hash) location.hash = hash;
      else paint({ keepScroll: true });
    } else if (target.id === "filter-sort") {
      session.sort = target.value;
      paint({ keepScroll: true });
    } else if (target.getAttribute("data-action") === "move-stage") {
      moveClient(target.getAttribute("data-client"), target.value);
    } else if (target.getAttribute("data-action") === "toggle-doc") {
      var person = AK.clientById(state, target.getAttribute("data-client"));
      if (!person) return;
      var docId = target.getAttribute("data-doc");
      person.checks[docId] = target.checked;
      AK.logActivity(state, (target.checked ? "Checked" : "Cleared") + " " + AK.docLabel(docId).toLowerCase() + " for " + person.name + ".");
      AK.persist(state);
      paint({ keepScroll: true });
    } else if (target.getAttribute("data-action") === "toggle-reminder") {
      var reminderId = target.getAttribute("data-id");
      if (target.checked) state.doneReminders[reminderId] = new Date().toISOString();
      else delete state.doneReminders[reminderId];
      AK.persist(state);
      toast("Reminder updated on this device.");
      paint({ keepScroll: true });
    } else if (target.getAttribute("data-action") === "payer-doc") {
      var payer = AK.payerById(state, target.getAttribute("data-id"));
      var id = target.getAttribute("data-doc");
      var docs = payer.docs.slice();
      if (target.checked && docs.indexOf(id) === -1) docs.push(id);
      if (!target.checked) docs = docs.filter(function (item) { return item !== id; });
      payer.docs = AK.DOCS.map(function (doc) { return doc.id; }).filter(function (doc) { return docs.indexOf(doc) !== -1; });
      AK.logActivity(state, "Updated required documents for " + payer.name + ".");
      AK.persist(state);
      paint({ keepScroll: true });
    } else if (target.id === "approver") {
      state.clinic.approverId = target.value;
      AK.persist(state);
      toast("Approver updated on this device.");
      var save = document.getElementById("save-state");
      if (save) save.textContent = savedText();
    } else if (target.id === "reminder-lead") {
      var buffer = Number(target.value);
      if (!isFinite(buffer)) return;
      state.clinic.reminderLeadDays = Math.max(0, Math.min(90, Math.round(buffer)));
      target.value = String(state.clinic.reminderLeadDays);
      AK.logActivity(state, "Set the clinic reminder buffer to " + state.clinic.reminderLeadDays + " days.");
      AK.persist(state);
      toast("Reminder buffer saved.");
      var note = document.getElementById("save-state");
      if (note) note.textContent = savedText();
    } else if (target.classList.contains("payer-lead")) {
      var rule = AK.payerById(state, target.getAttribute("data-id"));
      var lead = Number(target.value);
      if (!isFinite(lead)) return;
      rule.leadDays = Math.max(0, Math.min(180, Math.round(lead)));
      target.value = String(rule.leadDays);
      AK.logActivity(state, "Updated the sample lead time for " + rule.name + " to " + rule.leadDays + " days.");
      AK.persist(state);
      var tag = document.getElementById("save-" + rule.id);
      if (tag) tag.textContent = "Saved on this device";
    }
  });

  document.addEventListener("input", function (event) {
    var target = event.target;
    if (target.id === "auth-search") {
      session.q = target.value;
      paint({ keepScroll: true });
    } else if (target.id === "packet-search") {
      session.packetQuery = target.value;
      paint({ keepScroll: true });
    } else if (target.id === "clinic-name") {
      state.clinic.name = target.value.slice(0, 80);
      AK.persist(state);
      document.getElementById("clinic-name-label").textContent = state.clinic.name || "Clinic";
      var mark = document.getElementById("save-state");
      if (mark) mark.textContent = savedText();
    } else if (target.classList.contains("payer-name")) {
      var named = AK.payerById(state, target.getAttribute("data-id"));
      var nextName = target.value.slice(0, 80);
      if (!nextName.trim()) return;
      named.name = nextName;
      AK.persist(state);
      var heading = document.getElementById("payer-heading-" + named.id);
      if (heading) heading.textContent = named.name;
      var nameTag = document.getElementById("save-" + named.id);
      if (nameTag) nameTag.textContent = "Saved on this device";
    } else if (target.classList.contains("payer-notes")) {
      var noted = AK.payerById(state, target.getAttribute("data-id"));
      noted.notes = target.value.slice(0, 2000);
      AK.persist(state);
      var notesTag = document.getElementById("save-" + noted.id);
      if (notesTag) notesTag.textContent = "Saved on this device";
    } else if (target.getAttribute("data-action") === "draft-input") {
      onDraftInput(target.getAttribute("data-client"), target.getAttribute("data-kind"), target.value);
    }
  });

  document.addEventListener("submit", function (event) {
    if (event.target.id === "add-staff") addStaff(event);
  });

  document.addEventListener("dragstart", function (event) {
    var card = event.target.closest("[data-drag-client]");
    if (!card) return;
    if (event.target.closest("select, a, button, input, textarea, label")) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData("text/plain", card.getAttribute("data-drag-client"));
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("dragging");
  });

  document.addEventListener("dragend", function (event) {
    var card = event.target.closest("[data-drag-client]");
    if (card) card.classList.remove("dragging");
    document.querySelectorAll(".column.drag-over").forEach(function (col) { col.classList.remove("drag-over"); });
  });

  document.addEventListener("dragover", function (event) {
    var col = event.target.closest("[data-stage-col]");
    if (!col) return;
    event.preventDefault();
    col.classList.add("drag-over");
  });

  document.addEventListener("dragleave", function (event) {
    var col = event.target.closest("[data-stage-col]");
    if (!col || (event.relatedTarget && col.contains(event.relatedTarget))) return;
    col.classList.remove("drag-over");
  });

  document.addEventListener("drop", function (event) {
    var col = event.target.closest("[data-stage-col]");
    if (!col) return;
    event.preventDefault();
    col.classList.remove("drag-over");
    var id = event.dataTransfer.getData("text/plain");
    if (id) moveClient(id, col.getAttribute("data-stage-col"));
  });

  document.addEventListener("keydown", function (event) {
    var modal = document.getElementById("modal");
    if (!modal.hidden && event.key === "Tab") {
      var items = [document.getElementById("modal-cancel"), document.getElementById("modal-ok")];
      var index = items.indexOf(document.activeElement);
      if (event.shiftKey && (index <= 0)) {
        event.preventDefault();
        items[1].focus();
      } else if (!event.shiftKey && index === 1) {
        event.preventDefault();
        items[0].focus();
      }
      return;
    }
    if (event.key !== "Escape") return;
    if (!modal.hidden) {
      closeModal();
      return;
    }
    if (drawerClientId()) {
      closeDrawer();
      return;
    }
    closeMenu();
  });

  document.getElementById("modal-ok").addEventListener("click", function () {
    var handler = modalHandler;
    closeModal();
    if (handler) handler();
  });
  document.getElementById("modal-cancel").addEventListener("click", closeModal);
  document.getElementById("menu-btn").addEventListener("click", function () {
    var sidebar = document.getElementById("sidebar");
    var open = sidebar.classList.toggle("open");
    this.setAttribute("aria-expanded", open ? "true" : "false");
    document.getElementById("scrim").hidden = !open;
  });
  document.getElementById("sidebar").addEventListener("click", function (event) {
    if (event.target.closest("a")) closeMenu();
  });
  window.addEventListener("resize", function () {
    if (window.innerWidth > 900) closeMenu();
  });
  window.addEventListener("hashchange", function () {
    syncFromHash();
    closeMenu();
    var route = parseRoute();
    var same = routeView === route.view;
    routeView = route.view;
    paint({ keepScroll: same });
  });

  if (!AK.storageOk()) {
    var note = document.getElementById("storage-note");
    note.hidden = false;
    note.textContent = "This browser is not saving changes. They last until you close the tab. A local server or GitHub Pages can enable storage.";
  }
  syncFromHash();
  routeView = parseRoute().view;
  paint({ keepScroll: false });
})();
