/* AuthKeeper demo data. Every client, payer, and hour total is fictional. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.AK = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var KEY = "authkeeper.demo.v1";
  var canPersist = null;

  var DOCS = [
    { id: "treatment_plan", label: "Updated treatment plan" },
    { id: "assessment", label: "Assessment scores" },
    { id: "progress", label: "Progress graphs / summary" },
    { id: "bcba_sig", label: "BCBA signature" },
    { id: "parent_sig", label: "Parent signature" },
    { id: "diagnosis", label: "Diagnosis code" }
  ];

  var STAGES = [
    { id: "not_started", label: "Not started" },
    { id: "collecting", label: "Collecting docs" },
    { id: "ready", label: "Ready to submit" },
    { id: "submitted", label: "Submitted" },
    { id: "approved", label: "Approved" },
    { id: "denied", label: "Denied" }
  ];

  var SERVICE_NAMES = {
    "97153": "Direct therapy",
    "97155": "Protocol modification",
    "97156": "Parent training"
  };

  var ALL_DOCS = DOCS.map(function (d) { return d.id; });

  function storageOk() {
    if (canPersist !== null) return canPersist;
    try {
      var probe = "__authkeeper_probe__";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      canPersist = true;
    } catch (err) {
      canPersist = false;
    }
    return canPersist;
  }

  function docLabel(id) {
    for (var i = 0; i < DOCS.length; i++) if (DOCS[i].id === id) return DOCS[i].label;
    return id;
  }

  function stageLabel(id) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i].label;
    return id;
  }

  function atOffset(offset, now) {
    var base = now ? new Date(now) : new Date();
    var d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    d.setDate(d.getDate() + offset);
    return d;
  }

  function formatDate(date) {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function formatLongDate(date) {
    return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  }

  function initials(name) {
    return String(name || "")
      .split(/\s+/)
      .filter(Boolean)
      .map(function (part) { return part.charAt(0).toUpperCase() + "."; })
      .join("");
  }

  function sum(list, pick) {
    return list.reduce(function (total, item) { return total + (Number(pick(item)) || 0); }, 0);
  }

  function timeline(client) {
    var length = client.endOffset - client.startOffset;
    var phase = "active";
    if (client.endOffset < 0) phase = "expired";
    else if (client.startOffset > 0) phase = "upcoming";
    var daysElapsed = phase === "upcoming" ? 0 : phase === "expired" ? length : -client.startOffset;
    return {
      length: length,
      phase: phase,
      daysElapsed: daysElapsed,
      daysRemaining: client.endOffset
    };
  }

  function formatEarly(days) {
    var rounded = Math.max(1, Math.round(days));
    if (rounded >= 12) {
      var weeks = Math.max(1, Math.round(rounded / 7));
      return weeks === 1 ? "1 week early" : weeks + " weeks early";
    }
    return rounded === 1 ? "1 day early" : rounded + " days early";
  }

  function projectHours(authorized, used, daysElapsed, daysRemaining) {
    var safeAuth = Math.max(0, Number(authorized) || 0);
    var safeUsed = Math.max(0, Number(used) || 0);
    var result = {
      authorized: safeAuth,
      used: safeUsed,
      daysElapsed: daysElapsed,
      daysRemaining: daysRemaining,
      burnPerDay: 0,
      projectedUsed: safeUsed,
      unusedHours: Math.max(0, safeAuth - safeUsed),
      earlyDays: 0,
      pace: "neutral",
      message: "No hours authorized"
    };
    if (safeAuth <= 0) return result;
    if (daysRemaining < 0) {
      var endedUnused = safeAuth - safeUsed;
      result.unusedHours = endedUnused;
      if (endedUnused > 1) {
        result.pace = "slow";
        result.message = "Ended with " + Math.round(endedUnused) + " hours unused";
      } else if (endedUnused < -1) {
        result.pace = "over";
        result.message = "Ended " + Math.round(Math.abs(endedUnused)) + " hours over the authorization";
      } else {
        result.pace = "ok";
        result.message = "Ended on pace";
      }
      return result;
    }
    if (daysElapsed < 14) {
      result.pace = "neutral";
      result.message = "Too early in the period to project a burn rate";
      return result;
    }
    var burn = safeUsed / daysElapsed;
    var projected = safeUsed + burn * daysRemaining;
    result.burnPerDay = burn;
    result.projectedUsed = projected;
    if (projected > safeAuth + 0.75) {
      var hoursLeft = safeAuth - safeUsed;
      if (hoursLeft <= 0) {
        result.pace = "over";
        result.earlyDays = daysRemaining;
        result.unusedHours = hoursLeft;
        result.message = daysRemaining === 0
          ? "Authorization ends today and hours are already used up"
          : "Hours are already used up with " + daysRemaining + " days left";
        return result;
      }
      var daysToEmpty = hoursLeft / burn;
      var early = daysRemaining - daysToEmpty;
      result.earlyDays = early;
      if (early >= 1) {
        result.pace = "fast";
        result.unusedHours = 0;
        result.message = "On pace to run out " + formatEarly(early);
        return result;
      }
    }
    var unused = safeAuth - projected;
    result.unusedHours = unused;
    if (unused >= 8) {
      result.pace = "slow";
      result.message = "Will leave " + Math.round(unused) + " hours unused";
      return result;
    }
    result.pace = "ok";
    result.unusedHours = Math.max(0, unused);
    result.message = "On pace for this authorization window";
    return result;
  }

  function viewClient(client) {
    var clock = timeline(client);
    var services = client.services || [];
    var authorized = sum(services, function (s) { return s.authorized; });
    var used = sum(services, function (s) { return s.used; });
    var scheduled = sum(services, function (s) { return s.scheduled; });
    var lines = services.map(function (service) {
      return {
        code: service.code,
        name: SERVICE_NAMES[service.code] || service.code,
        authorized: service.authorized,
        used: service.used,
        scheduled: service.scheduled,
        projection: projectHours(service.authorized, service.used, clock.daysElapsed, clock.daysRemaining)
      };
    });
    return {
      timeline: clock,
      authorized: authorized,
      used: used,
      scheduled: scheduled,
      overall: projectHours(authorized, used, clock.daysElapsed, clock.daysRemaining),
      lines: lines
    };
  }

  function isAtRisk(projection) {
    if (!projection || projection.daysRemaining < 0) return false;
    if (projection.pace === "fast" && projection.earlyDays >= 7) return true;
    if (projection.pace === "over") return true;
    if (projection.pace === "slow" && projection.unusedHours >= 15) return true;
    return false;
  }

  function payerById(state, id) {
    var payers = state.payers || [];
    for (var i = 0; i < payers.length; i++) if (payers[i].id === id) return payers[i];
    return { id: id || "unknown", name: "Unknown payer", leadDays: 21, docs: ALL_DOCS.slice(), notes: "" };
  }

  function completeness(client, payer) {
    var required = (payer && payer.docs && payer.docs.length) ? payer.docs : [];
    var checks = client.checks || {};
    var missing = required.filter(function (id) { return !checks[id]; });
    var done = required.length - missing.length;
    return {
      pct: required.length ? Math.round((done / required.length) * 100) : 100,
      done: done,
      total: required.length,
      missing: missing,
      required: required
    };
  }

  function daysPhrase(days) {
    if (days === 0) return "ends today";
    if (days === 1) return "expires in 1 day";
    if (days > 1) return "expires in " + days + " days";
    if (days === -1) return "ended yesterday";
    return "ended " + Math.abs(days) + " days ago";
  }

  function concern(state, client) {
    var payer = payerById(state, client.payerId);
    var view = viewClient(client);
    var comp = completeness(client, payer);
    var days = client.endOffset;
    var buffer = Number(state.clinic && state.clinic.reminderLeadDays);
    if (!isFinite(buffer)) buffer = 7;
    var tone = "ok";
    var title = "On track";
    var detail = view.overall.message;
    if (days < 0 && client.stage === "denied") {
      tone = "urgent";
      title = "Reauth denied";
      detail = "Authorization " + daysPhrase(days) + " and the last packet was denied.";
    } else if (days < 0) {
      tone = "urgent";
      title = "Authorization expired";
      detail = "Authorization " + daysPhrase(days) + ". " + view.overall.message + ".";
    } else if (days <= 14 && client.stage !== "submitted" && client.stage !== "approved") {
      tone = "urgent";
      title = days === 0 ? "Ends today" : "Expires in " + days + " days";
      detail = "Packet is " + stageLabel(client.stage).toLowerCase() + ".";
      if (comp.missing.length) detail += " Missing: " + comp.missing.map(docLabel).join(", ") + ".";
    } else if (view.overall.pace === "fast" || view.overall.pace === "over") {
      tone = "watch";
      title = view.overall.message;
      detail = days + " days remain. Review the schedule before approved hours run out.";
    } else if ((client.stage === "not_started" || client.stage === "collecting") && days <= payer.leadDays + buffer) {
      tone = "watch";
      title = "Inside the reauth window";
      detail = payer.name + " needs " + payer.leadDays + " days of lead time, and this authorization expires in " + days + " days.";
    } else if (comp.missing.length && days <= 30 && client.stage !== "approved") {
      tone = "watch";
      title = "Packet incomplete";
      detail = "Missing " + comp.missing.map(docLabel).join(", ") + ".";
    } else if (view.overall.pace === "slow" && view.overall.unusedHours >= 15) {
      tone = "watch";
      title = view.overall.message;
      detail = "Approved hours are ahead of the current schedule.";
    } else if (days <= 30) {
      tone = "soon";
      title = days === 0 ? "Ends today" : "Expires in " + days + " days";
      detail = stageLabel(client.stage) + " with " + payer.name + ".";
    }
    var score = 0;
    if (client.stage === "denied") score += 500;
    if (days < 0) score += 800 + Math.min(20, -days) * 5;
    else score += Math.max(0, 140 - days * 3);
    if (view.overall.pace === "fast") score += 36 + Math.min(48, Math.round(view.overall.earlyDays));
    if (view.overall.pace === "over") score += 90;
    if (view.overall.pace === "slow" && view.overall.unusedHours >= 15) score += 24;
    if ((client.stage === "not_started" || client.stage === "collecting") && days >= 0 && days <= payer.leadDays) score += 48;
    if (comp.missing.length && days >= 0 && days <= 21 && client.stage !== "approved") score += comp.missing.length * 7;
    if (tone === "ok") score -= 200;
    return { tone: tone, title: title, detail: detail, score: score, view: view, payer: payer, completeness: comp };
  }

  function statusChips(client) {
    var view = viewClient(client);
    var chips = [];
    if (view.timeline.phase === "expired") chips.push({ key: "expired", label: "Expired" });
    else if (client.endOffset <= 14) chips.push({ key: "critical", label: "Expiring" });
    else if (client.endOffset <= 30) chips.push({ key: "soon", label: "Expiring soon" });
    else if (isAtRisk(view.overall)) chips.push({ key: "risk", label: "At risk" });
    else chips.push({ key: "ok", label: "On track" });
    if (view.timeline.phase === "active" && client.endOffset <= 30 && isAtRisk(view.overall)) {
      chips.push({
        key: view.overall.pace === "slow" ? "slow" : "risk",
        label: view.overall.pace === "slow" ? "Under-used" : "Over-pace"
      });
    }
    return chips;
  }

  function kpis(state) {
    var counts = { active: 0, expiring: 0, risk: 0, ready: 0 };
    (state.clients || []).forEach(function (client) {
      var view = viewClient(client);
      if (view.timeline.phase === "active") counts.active += 1;
      if (view.timeline.phase === "active" && client.endOffset <= 30) counts.expiring += 1;
      if (view.timeline.phase === "active" && isAtRisk(view.overall)) counts.risk += 1;
      if (client.stage === "ready") counts.ready += 1;
    });
    return counts;
  }

  function buildReminders(state) {
    var buffer = Number(state.clinic && state.clinic.reminderLeadDays);
    if (!isFinite(buffer)) buffer = 7;
    var items = [];
    (state.clients || []).forEach(function (client) {
      var payer = payerById(state, client.payerId);
      var view = viewClient(client);
      var comp = completeness(client, payer);
      var days = client.endOffset;
      var who = initials(client.name);
      var activeStages = client.stage === "not_started" || client.stage === "collecting";
      if (client.stage === "denied") {
        items.push({
          id: "denied:" + client.id,
          clientId: client.id,
          rank: -120 + days,
          tone: "urgent",
          text: "Rebuild the packet for " + who + " — the last reauth was denied and the authorization " + daysPhrase(days) + "."
        });
      } else if (activeStages && days <= payer.leadDays + buffer) {
        var sentence;
        if (days < 0) {
          sentence = "Start reauth for " + who + " — authorization " + daysPhrase(days) + ", " + payer.name + " needs " + payer.leadDays + " days lead time";
        } else if (days === 0) {
          sentence = "Start reauth for " + who + " — expires today, " + payer.name + " needs " + payer.leadDays + " days lead time";
        } else if (days === 1) {
          sentence = "Start reauth for " + who + " — expires in 1 day, " + payer.name + " needs " + payer.leadDays + " days lead time";
        } else {
          sentence = "Start reauth for " + who + " — expires in " + days + " days, " + payer.name + " needs " + payer.leadDays + " days lead time";
        }
        items.push({
          id: "reauth:" + client.id,
          clientId: client.id,
          rank: days - 40,
          tone: days <= payer.leadDays ? "urgent" : "watch",
          text: sentence
        });
      }
      if (client.stage === "submitted" && days >= 0 && days <= 14) {
        items.push({
          id: "followup:" + client.id,
          clientId: client.id,
          rank: days - 10,
          tone: "watch",
          text: "Follow up with " + payer.name + " on " + who + " — reauth is submitted and the authorization " + (days === 0 ? "ends today" : "ends in " + days + " days") + "."
        });
      }
      if (client.stage === "ready" && days >= 0) {
        if (comp.missing.length) {
          items.push({
            id: "ready-gap:" + client.id,
            clientId: client.id,
            rank: days - 5,
            tone: "urgent",
            text: "Packet for " + who + " is marked ready but still missing " + comp.missing.map(docLabel).join(", ") + " — " + days + " days left."
          });
        } else {
          items.push({
            id: "submit:" + client.id,
            clientId: client.id,
            rank: days,
            tone: days <= 21 ? "watch" : "calm",
            text: "Submit the packet for " + who + " — it is ready, and the authorization ends in " + days + " days."
          });
        }
      } else if (comp.missing.length && days >= 0 && days <= 21 && client.stage !== "approved" && client.stage !== "submitted") {
        items.push({
          id: "docs:" + client.id,
          clientId: client.id,
          rank: days,
          tone: days <= 10 ? "urgent" : "watch",
          text: "Finish packet items for " + who + " — still missing " + comp.missing.map(docLabel).join(", ") + ", with " + days + " days left."
        });
      }
      if (view.timeline.phase === "active" && (view.overall.pace === "fast" || view.overall.pace === "over")) {
        items.push({
          id: "burn:" + client.id,
          clientId: client.id,
          rank: 30 + days,
          tone: "watch",
          text: "Review hours for " + who + " — " + view.overall.message.charAt(0).toLowerCase() + view.overall.message.slice(1) + "."
        });
      }
      if (view.timeline.phase === "active" && view.overall.pace === "slow" && view.overall.unusedHours >= 15) {
        items.push({
          id: "slow:" + client.id,
          clientId: client.id,
          rank: 50 + days,
          tone: "calm",
          text: "Fill open hours for " + who + " — " + view.overall.message.charAt(0).toLowerCase() + view.overall.message.slice(1) + "."
        });
      }
    });
    items.sort(function (a, b) { return a.rank - b.rank || a.text.localeCompare(b.text); });
    return items;
  }

  function serviceLine(code, authorized, used, scheduled) {
    return { code: code, authorized: authorized, used: used, scheduled: scheduled };
  }

  function checks(map) {
    var out = {};
    ALL_DOCS.forEach(function (id) { out[id] = Boolean(map[id]); });
    return out;
  }

  function buildSample() {
    return {
      version: 1,
      sample: true,
      savedAt: null,
      clinic: {
        name: "Lumen Path ABA",
        reminderLeadDays: 7,
        approverId: "s1",
        staff: [
          { id: "s1", name: "Alex Rivera", role: "BCBA, Clinical Director" },
          { id: "s2", name: "Sam Okonkwo", role: "Authorization Coordinator" },
          { id: "s3", name: "Quinn Adler", role: "Office Manager" }
        ]
      },
      payers: [
        {
          id: "bluepine",
          name: "Bluepine Health",
          leadDays: 21,
          docs: ALL_DOCS.slice(),
          notes: "Sample rule: ask for an updated treatment plan when weekly 97153 hours change by more than two hours. Bluepine Health is fictional and this note is not an official policy."
        },
        {
          id: "sunmark",
          name: "Sunmark Medicaid Plan",
          leadDays: 30,
          docs: ALL_DOCS.slice(),
          notes: "Sample rule: include a progress summary and the diagnosis code with the packet. Sunmark Medicaid Plan is fictional. It is not a state Medicaid agency and not a real plan."
        },
        {
          id: "harborlight",
          name: "Harborlight Commercial",
          leadDays: 14,
          docs: ALL_DOCS.slice(),
          notes: "Sample rule: a BCBA signature is required before the office marks a packet ready. Harborlight Commercial is fictional."
        },
        {
          id: "northwind",
          name: "Northwind Behavioral",
          leadDays: 21,
          docs: ALL_DOCS.slice(),
          notes: "Sample rule: include a goal-by-goal progress note for the expiring period. Northwind Behavioral is fictional."
        },
        {
          id: "cedar",
          name: "Cedar & Co. Health",
          leadDays: 10,
          docs: ALL_DOCS.slice(),
          notes: "Sample rule: the lead time is short, and a parent signature is still required on the treatment plan. Cedar & Co. Health is fictional."
        }
      ],
      clients: [
        {
          id: "jordan-hale",
          name: "Jordan Hale",
          age: 6,
          setting: "Home and clinic",
          payerId: "bluepine",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -72,
          endOffset: 18,
          services: [
            serviceLine("97153", 112, 106, 14),
            serviceLine("97155", 24, 23, 3),
            serviceLine("97156", 14, 13, 1)
          ],
          checks: checks({ treatment_plan: true, assessment: true, diagnosis: true })
        },
        {
          id: "maya-chen",
          name: "Maya Chen",
          age: 4,
          setting: "Clinic",
          payerId: "sunmark",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "collecting",
          startOffset: -62,
          endOffset: 28,
          services: [
            serviceLine("97153", 114, 78, 16),
            serviceLine("97155", 22, 15, 4),
            serviceLine("97156", 14, 10, 2)
          ],
          checks: checks({ treatment_plan: true, assessment: true, bcba_sig: true, diagnosis: true })
        },
        {
          id: "elias-navarro",
          name: "Elias Navarro",
          age: 8,
          setting: "Home",
          payerId: "harborlight",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "ready",
          startOffset: -45,
          endOffset: 45,
          services: [
            serviceLine("97153", 116, 43, 8),
            serviceLine("97155", 22, 8, 1),
            serviceLine("97156", 12, 4, 1)
          ],
          checks: checks({ treatment_plan: true, assessment: true, progress: true, bcba_sig: true, parent_sig: true, diagnosis: true })
        },
        {
          id: "priya-shah",
          name: "Priya Shah",
          age: 5,
          setting: "Clinic",
          payerId: "northwind",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "submitted",
          startOffset: -81,
          endOffset: 9,
          services: [
            serviceLine("97153", 90, 81, 6),
            serviceLine("97155", 18, 16, 1),
            serviceLine("97156", 12, 11, 1)
          ],
          checks: checks({ treatment_plan: true, assessment: true, progress: true, bcba_sig: true, parent_sig: true, diagnosis: true })
        },
        {
          id: "owen-brooks",
          name: "Owen Brooks",
          age: 7,
          setting: "Home and clinic",
          payerId: "cedar",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -40,
          endOffset: 80,
          services: [
            serviceLine("97153", 124, 41, 16),
            serviceLine("97155", 22, 7, 3),
            serviceLine("97156", 14, 5, 1)
          ],
          checks: checks({ diagnosis: true })
        },
        {
          id: "sofia-alvarez",
          name: "Sofia Alvarez",
          age: 3,
          setting: "Home",
          payerId: "bluepine",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "collecting",
          startOffset: -85,
          endOffset: 5,
          services: [
            serviceLine("97153", 92, 87, 4),
            serviceLine("97155", 18, 17, 1),
            serviceLine("97156", 10, 9, 1)
          ],
          checks: checks({ treatment_plan: true, assessment: true, bcba_sig: true, diagnosis: true })
        },
        {
          id: "noah-kim",
          name: "Noah Kim",
          age: 9,
          setting: "Clinic",
          payerId: "sunmark",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "ready",
          startOffset: -78,
          endOffset: 12,
          services: [
            serviceLine("97153", 100, 87, 8),
            serviceLine("97155", 18, 16, 2),
            serviceLine("97156", 12, 10, 2)
          ],
          checks: checks({ treatment_plan: true, assessment: true, progress: true, bcba_sig: true, parent_sig: true, diagnosis: true })
        },
        {
          id: "amelia-wright",
          name: "Amelia Wright",
          age: 6,
          setting: "Clinic",
          payerId: "harborlight",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -8,
          endOffset: 100,
          services: [
            serviceLine("97153", 108, 4, 16),
            serviceLine("97155", 20, 1, 3),
            serviceLine("97156", 12, 1, 1)
          ],
          checks: checks({})
        },
        {
          id: "liam-patel",
          name: "Liam Patel",
          age: 11,
          setting: "Home and clinic",
          payerId: "northwind",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "collecting",
          startOffset: -68,
          endOffset: 22,
          services: [
            serviceLine("97153", 76, 43, 4),
            serviceLine("97155", 16, 9, 1),
            serviceLine("97156", 8, 5, 1)
          ],
          checks: checks({ treatment_plan: true, progress: true, diagnosis: true })
        },
        {
          id: "harper-diaz",
          name: "Harper Diaz",
          age: 5,
          setting: "Home",
          payerId: "bluepine",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -63,
          endOffset: 27,
          services: [
            serviceLine("97153", 140, 127, 22),
            serviceLine("97155", 26, 24, 4),
            serviceLine("97156", 14, 13, 2)
          ],
          checks: checks({ treatment_plan: true, diagnosis: true })
        },
        {
          id: "ethan-cole",
          name: "Ethan Cole",
          age: 7,
          setting: "Clinic",
          payerId: "cedar",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "approved",
          startOffset: -57,
          endOffset: 33,
          services: [
            serviceLine("97153", 110, 69, 12),
            serviceLine("97155", 22, 14, 2),
            serviceLine("97156", 12, 8, 2)
          ],
          checks: checks({ treatment_plan: true, assessment: true, progress: true, bcba_sig: true, parent_sig: true, diagnosis: true })
        },
        {
          id: "zoe-bennett",
          name: "Zoe Bennett",
          age: 4,
          setting: "Home",
          payerId: "sunmark",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "ready",
          startOffset: -76,
          endOffset: 14,
          services: [
            serviceLine("97153", 84, 71, 8),
            serviceLine("97155", 16, 14, 1),
            serviceLine("97156", 10, 8, 1)
          ],
          checks: checks({ treatment_plan: true, assessment: true, progress: true, bcba_sig: true, diagnosis: true })
        },
        {
          id: "caleb-nguyen",
          name: "Caleb Nguyen",
          age: 10,
          setting: "Clinic",
          payerId: "harborlight",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -10,
          endOffset: 110,
          services: [
            serviceLine("97153", 124, 4, 12),
            serviceLine("97155", 22, 1, 3),
            serviceLine("97156", 14, 1, 1)
          ],
          checks: checks({ diagnosis: true })
        },
        {
          id: "riley-morgan",
          name: "Riley Morgan",
          age: 8,
          setting: "Home and clinic",
          payerId: "northwind",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "denied",
          startOffset: -93,
          endOffset: -3,
          services: [
            serviceLine("97153", 78, 63, 0),
            serviceLine("97155", 14, 11, 0),
            serviceLine("97156", 8, 6, 0)
          ],
          checks: checks({ treatment_plan: true, assessment: true })
        },
        {
          id: "aisha-rahman",
          name: "Aisha Rahman",
          age: 6,
          setting: "Home",
          payerId: "bluepine",
          diagnosis: "F84.0",
          bcba: "Alex Rivera",
          stage: "not_started",
          startOffset: -38,
          endOffset: 52,
          services: [
            serviceLine("97153", 108, 39, 8),
            serviceLine("97155", 20, 7, 2),
            serviceLine("97156", 12, 4, 2)
          ],
          checks: checks({ treatment_plan: true, assessment: true, diagnosis: true })
        }
      ],
      drafts: {},
      doneReminders: {},
      activity: [
        { id: "a1", offsetDays: -1, text: "Sam Okonkwo moved Noah Kim to Ready to submit." },
        { id: "a2", offsetDays: -2, text: "Quinn Adler checked the updated treatment plan for Sofia Alvarez." },
        { id: "a3", offsetDays: -4, text: "Alex Rivera moved Ethan Cole to Approved." },
        { id: "a4", offsetDays: -6, text: "Sam Okonkwo moved Priya Shah to Submitted." },
        { id: "a5", offsetDays: -9, text: "Sample timeline started for Lumen Path ABA. These entries are fictional." }
      ]
    };
  }

  function blankChecks() {
    return checks({});
  }

  function normalize(state) {
    var fresh = buildSample();
    state.version = 1;
    state.sample = true;
    state.clinic = state.clinic || {};
    if (!state.clinic.name) state.clinic.name = fresh.clinic.name;
    var buffer = Number(state.clinic.reminderLeadDays);
    state.clinic.reminderLeadDays = isFinite(buffer) ? Math.max(0, Math.min(90, Math.round(buffer))) : 7;
    if (!Array.isArray(state.clinic.staff) || !state.clinic.staff.length) state.clinic.staff = fresh.clinic.staff;
    state.clinic.staff = state.clinic.staff.filter(function (person) {
      return person && person.id && String(person.name || "").trim();
    }).map(function (person) {
      return { id: String(person.id), name: String(person.name).slice(0, 80), role: String(person.role || "Staff").slice(0, 80) };
    });
    if (!state.clinic.staff.length) state.clinic.staff = fresh.clinic.staff;
    if (!state.clinic.staff.some(function (person) { return person.id === state.clinic.approverId; })) {
      state.clinic.approverId = state.clinic.staff[0].id;
    }
    if (!Array.isArray(state.payers) || !state.payers.length) state.payers = fresh.payers;
    state.payers.forEach(function (payer) {
      var lead = Number(payer.leadDays);
      payer.leadDays = isFinite(lead) ? Math.max(0, Math.min(180, Math.round(lead))) : 21;
      payer.name = String(payer.name || "Payer").slice(0, 80);
      payer.notes = String(payer.notes || "").slice(0, 2000);
      var docs = Array.isArray(payer.docs) ? payer.docs.filter(function (id) { return ALL_DOCS.indexOf(id) !== -1; }) : ALL_DOCS.slice();
      payer.docs = DOCS.map(function (doc) { return doc.id; }).filter(function (id) { return docs.indexOf(id) !== -1; });
    });
    if (!Array.isArray(state.clients)) state.clients = fresh.clients;
    state.clients.forEach(function (client) {
      client.checks = client.checks || {};
      ALL_DOCS.forEach(function (id) { client.checks[id] = Boolean(client.checks[id]); });
      client.services = Array.isArray(client.services) ? client.services : [];
    });
    state.drafts = state.drafts || {};
    state.doneReminders = state.doneReminders || {};
    if (!Array.isArray(state.activity)) state.activity = [];
    return state;
  }

  function persist(state) {
    state.savedAt = new Date().toISOString();
    if (!storageOk()) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  function load() {
    if (storageOk()) {
      try {
        var raw = localStorage.getItem(KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.version === 1 && Array.isArray(parsed.clients)) return normalize(parsed);
        }
      } catch (err) { /* fall through to a fresh sample */ }
    }
    var sample = buildSample();
    persist(sample);
    return sample;
  }

  function reset() {
    if (storageOk()) {
      try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
    }
    var sample = buildSample();
    persist(sample);
    return sample;
  }

  function logActivity(state, text) {
    state.activity = state.activity || [];
    state.activity.unshift({
      id: "act-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 10000),
      at: new Date().toISOString(),
      text: text
    });
    if (state.activity.length > 80) state.activity.length = 80;
  }

  function activityTime(entry, now) {
    if (typeof entry.offsetDays === "number") return atOffset(entry.offsetDays, now);
    var parsed = new Date(entry.at);
    if (isNaN(parsed.getTime())) return now ? new Date(now) : new Date();
    return parsed;
  }

  function clientById(state, id) {
    var clients = state.clients || [];
    for (var i = 0; i < clients.length; i++) if (clients[i].id === id) return clients[i];
    return null;
  }

  function approverName(state) {
    var staff = (state.clinic && state.clinic.staff) || [];
    for (var i = 0; i < staff.length; i++) if (staff[i].id === state.clinic.approverId) return staff[i];
    return staff[0] || { id: "", name: "A staff member", role: "Staff" };
  }

  function hourList(view) {
    return view.lines.map(function (line) {
      return line.code + " " + line.name + ": " + line.used + " used of " + line.authorized + " authorized, " + line.scheduled + " scheduled (" + line.projection.message + ")";
    }).join("\n");
  }

  function checklistBlock(comp) {
    if (!comp.required.length) return "This payer currently has no required documents checked.";
    return comp.required.map(function (id) {
      return (comp.missing.indexOf(id) === -1 ? "[ready] " : "[missing] ") + docLabel(id);
    }).join("\n");
  }

  function makeDraft(state, client, kind) {
    var payer = payerById(state, client.payerId);
    var view = viewClient(client);
    var comp = completeness(client, payer);
    var person = approverName(state);
    var today = formatLongDate(atOffset(0));
    var start = formatLongDate(atOffset(client.startOffset));
    var end = formatLongDate(atOffset(client.endOffset));
    var clinic = state.clinic.name || "Clinic";
    var header = clinic + "\n" + today + "\n\nClient: " + client.name + " (fictional sample record)\nPayer: " + payer.name + "\nDiagnosis code: " + client.diagnosis + "\nAuthorization window: " + start + " – " + end + "\nSetting: " + client.setting + "\nSupervising BCBA on the sample roster: " + client.bcba + "\n";
    var hours = "Hours this period (fictional):\nAuthorized: " + view.authorized + "\nUsed to date: " + view.used + " (" + (view.authorized ? Math.round((view.used / view.authorized) * 100) : 0) + "%)\nScheduled ahead: " + view.scheduled + "\nProjection: " + view.overall.message + ".\n";
    if (view.overall.burnPerDay) {
      hours += "Recent pace: about " + (Math.round(view.overall.burnPerDay * 70) / 10) + " hours per week across these codes.\n";
    }
    hours += "\nBy service:\n" + hourList(view) + "\n";
    var packet = "Packet against " + payer.name + " (" + payer.leadDays + "-day sample lead time), " + comp.pct + "% complete:\n" + checklistBlock(comp) + "\n";
    if (kind === "letter") {
      return header + "\nReauthorization cover letter — AI draft (demo)\n\nTo the " + payer.name + " authorizations team,\n\n" + clinic + " is preparing a request to continue ABA services for " + client.name + " so care is not interrupted when the current authorization ends on " + end + " (" + daysPhrase(client.endOffset) + ").\n\n" + hours + "\n" + packet + "\nPlease treat the enclosed treatment plan, progress summary, and signatures as the clinic's packet once each missing line above is actually complete. This letter does not determine medical necessity. The supervising BCBA needs to write that justification, edit this draft, and a person on the team needs to approve it before it is used.\n\nThis text was produced by an on-device template (AI draft — demo). It has not been sent to a payer or a family.\n\nSincerely,\n" + person.name + "\n" + person.role + "\n" + clinic + "\n";
    }
    return header + "\nProgress summary — AI draft (demo)\n\n" + hours + "\n" + packet + "\nTemplate notes for the BCBA to replace with the real record:\n- Do not invent assessment scores in this draft. Attach the score report the clinic already keeps (for example VB-MAPP, AFLS, or ABLLS-R) and cite those numbers yourself.\n- Summarize goal movement in the family's words and in the data: what is met, what is emerging, and what still needs teaching time.\n- Name any schedule change that explains a fast burn or unused hours, so the next authorization matches the week the child actually attends.\n\nRecommendation for the BCBA to edit: continue services at a level that matches current progress and attendance, and resolve the hour projection above before the end date so care does not pause and approved hours are not left unused.\n\nThis summary is an on-device template (AI draft — demo), not a clinical record and not a submission.\n";
  }

  return {
    KEY: KEY,
    DOCS: DOCS,
    STAGES: STAGES,
    SERVICE_NAMES: SERVICE_NAMES,
    storageOk: storageOk,
    docLabel: docLabel,
    stageLabel: stageLabel,
    atOffset: atOffset,
    formatDate: formatDate,
    formatLongDate: formatLongDate,
    initials: initials,
    timeline: timeline,
    projectHours: projectHours,
    viewClient: viewClient,
    isAtRisk: isAtRisk,
    payerById: payerById,
    completeness: completeness,
    concern: concern,
    statusChips: statusChips,
    kpis: kpis,
    buildReminders: buildReminders,
    buildSample: buildSample,
    blankChecks: blankChecks,
    normalize: normalize,
    persist: persist,
    load: load,
    reset: reset,
    logActivity: logActivity,
    activityTime: activityTime,
    clientById: clientById,
    approverName: approverName,
    makeDraft: makeDraft,
    daysPhrase: daysPhrase
  };
});
