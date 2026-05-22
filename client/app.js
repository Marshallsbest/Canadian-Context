/**
 * 🇨🇦 CANADIAN CONTEXT — Main Application Controller
 * Fetches data from the Express API, drives the D3 timeline,
 * populates inspector panels, and handles all UI interactions.
 */

const API_BASE = '/api';

/* ============================================================
   STATE
   ============================================================ */
let currentPolicyId = null;
let allPolicies = [];

/* ============================================================
   INITIALISE
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  await loadTimeline();
  await loadDiscrepancies();
  wireModalControls();
  wireEditSubmit();
});

/* ============================================================
   1. TIMELINE — fetch policies, draw D3 chart
   ============================================================ */
async function loadTimeline() {
  try {
    const res = await fetch(`${API_BASE}/policies`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    allPolicies = await res.json();

    if (!Array.isArray(allPolicies) || allPolicies.length === 0) {
      console.warn('[Timeline] No policies returned from API.');
      return;
    }

    // Expose global callback for timeline.js click handler
    window.loadPolicyDetails = loadPolicyDetails;

    // Draw the D3 timeline (timeline.js exposes drawTimeline globally)
    if (typeof drawTimeline === 'function') {
      drawTimeline(allPolicies);
    } else {
      console.error('[Timeline] drawTimeline not found — ensure timeline.js is loaded before app.js.');
    }

    // Auto-load the first policy so the inspector is never blank
    if (allPolicies.length > 0) {
      loadPolicyDetails(allPolicies[0].id);
    }
  } catch (err) {
    console.error('[Timeline] Failed to load policies:', err);
    showToast('⚠️ Could not load timeline data. Is the server running?', 'error');
  }
}

/* ============================================================
   2. INSPECTOR — load Before & After context for a policy
   ============================================================ */
async function loadPolicyDetails(policyId) {
  currentPolicyId = policyId;

  // Update badge to loading state
  setEl('billStatusBadge', '⏳ Loading…');
  setEl('inspectorBillTitle', '');

  // Hide placeholder, show details section
  hide('inspectorInstructions');
  show('contextDetails');

  try {
    const res = await fetch(`${API_BASE}/policy/${policyId}/context`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    renderContextPanel(data);
    renderOmissionsPanel(data);
  } catch (err) {
    console.error('[Inspector] Failed to load policy context:', err);
    setEl('billStatusBadge', '❌ Error');
  }
}

function renderContextPanel(data) {
  const { policy, discrepancyReport, hiddenAspects } = data;
  if (!policy) return;

  // Header
  setEl('inspectorBillTitle', `${policy.billNumber || policy.id}: ${policy.title}`);

  // Status badge with alignment colour
  const alignmentColors = {
    Orange: '#F79C1D',
    Red: '#E1261C',
    Blue: '#0D5CA6',
    Green: '#3D9B35'
  };
  const badge = document.getElementById('billStatusBadge');
  if (badge) {
    badge.textContent = policy.status || 'Active';
    badge.style.background = alignmentColors[policy.alignment] || '#C8102E';
    badge.style.color = '#FFF';
  }

  // Stage 1 — The Promise
  setEl('stagePromiseText', policy.campaignPromise || 'No campaign promise recorded for this bill.');

  // Stage 2 — Before
  const beforeVibe = policy.sentimentBefore?.vibe || 'Neutral';
  const beforeScore = policy.sentimentBefore?.score ?? '—';
  setEl('stageBeforeVibe', beforeVibe, { className: `vibe-tag ${vibeClass(beforeVibe)}` });
  setEl('stageBeforeScore', `Score: ${beforeScore}`);
  renderHeadlines('stageBeforeHeadlines', policy.headlinesBefore || []);

  // Stage 3 — Hidden Payload
  renderHiddenPayload(hiddenAspects || policy.nonTopicalAspects || []);

  // Stage 4 — After
  const afterVibe = policy.sentimentAfter?.vibe || 'Neutral';
  const afterScore = policy.sentimentAfter?.score ?? '—';
  setEl('stageAfterVibe', afterVibe, { className: `vibe-tag ${vibeClass(afterVibe)}` });
  setEl('stageAfterScore', `Score: ${afterScore}`);
  renderHeadlines('stageAfterHeadlines', policy.headlinesAfter || []);

  // Discrepancy inline within context panel
  if (discrepancyReport && discrepancyReport.contradicts) {
    const block = document.getElementById('stagePromiseText');
    if (block) {
      block.style.borderLeft = '4px solid #F79C1D';
      block.style.paddingLeft = '8px';
      block.title = `⚠️ Contradiction: ${discrepancyReport.reason}`;
    }
  }
}

function renderOmissionsPanel(data) {
  const { policy, omission } = data;
  if (!policy) return;

  // Hansard tags
  renderTagList('hansardTags', policy.hansardTopics || []);
  // News tags
  renderTagList('newsTags', policy.newsTopics || []);

  // Omission report
  if (omission && omission.omittedFacts && omission.omittedFacts.length > 0) {
    show('omissionReport');
    setEl('omissionText', omission.omittedFacts.join(' | '));
  } else {
    hide('omissionReport');
  }
}

/* ============================================================
   3. DISCREPANCIES — populate Bait-and-Switch panel
   ============================================================ */
async function loadDiscrepancies() {
  try {
    const res = await fetch(`${API_BASE}/discrepancies`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const discrepancies = await res.json();
    renderDiscrepanciesList(discrepancies);
  } catch (err) {
    console.error('[Discrepancies] Failed:', err);
  }
}

function renderDiscrepanciesList(items) {
  const container = document.getElementById('discrepanciesList');
  if (!container) return;

  if (!items || items.length === 0) {
    container.innerHTML = '<p class="placeholder-text">No conflicts detected.</p>';
    return;
  }

  container.innerHTML = items.map(item => {
    const policyTitle = item.policy?.title || item.policy?.id || 'Unknown Bill';
    const promiseText = item.promise?.text || 'No promise text available.';
    const reason = item.reason || 'Conflict detected.';
    return `
      <div class="discrepancy-card">
        <div class="discrepancy-title">🚨 ${policyTitle}</div>
        <div class="discrepancy-text">Promise: "${truncate(promiseText, 120)}"</div>
        <div class="discrepancy-reason">${reason}</div>
      </div>
    `;
  }).join('');
}

/* ============================================================
   4. REPUTATION VOTING (global function used by inline onclick)
   ============================================================ */
window.voteReputation = async (username, voteType) => {
  try {
    const res = await fetch(`${API_BASE}/reputation/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, voteType })
    });
    const data = await res.json();
    if (data.success) {
      showToast(`✅ Vote recorded. New rep: ${data.user.reputationScore}`, 'success');
      const repTag = document.querySelector('.rep-tag');
      if (repTag && data.user.username === username) {
        repTag.textContent = `Rep: ${data.user.reputationScore}`;
      }
    }
  } catch (err) {
    showToast('❌ Vote failed.', 'error');
  }
};

/* ============================================================
   5. EDIT RECORD OF TRUTH
   ============================================================ */
function wireEditSubmit() {
  const btn = document.getElementById('submitEditBtn');
  if (!btn) return;

  btn.addEventListener('click', () => {
    const policy = document.getElementById('policyEditSelect')?.value;
    const text = document.getElementById('editProposalText')?.value?.trim();

    if (!text) {
      showToast('⚠️ Please enter a proposed clause or fact before submitting.', 'error');
      return;
    }

    const repScore = parseInt(document.getElementById('repScore')?.textContent || '0', 10);
    if (repScore < 50) {
      showToast('🔒 You need a Reputation Score ≥ 50 to submit edits.', 'error');
      return;
    }

    // Simulate submission (persists to API in a real build)
    showToast(`📋 Submission queued for peer review — ${policy}: "${truncate(text, 60)}"`, 'success');
    document.getElementById('editProposalText').value = '';
  });
}

/* ============================================================
   6. PRO UPGRADE MODAL
   ============================================================ */
function wireModalControls() {
  const upgradeBtn = document.getElementById('upgradeBtn');
  const closeBtn   = document.getElementById('closeProModalBtn');
  const checkoutBtn= document.getElementById('checkoutBtn');
  const modal      = document.getElementById('proModal');

  if (upgradeBtn) upgradeBtn.addEventListener('click', () => show('proModal'));
  if (closeBtn)   closeBtn.addEventListener('click', () => hide('proModal'));

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) hide('proModal');
    });
  }

  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', async () => {
      checkoutBtn.textContent = '⏳ Processing…';
      checkoutBtn.disabled = true;
      try {
        const res = await fetch(`${API_BASE}/stripe/checkout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ planType: 'pro' })
        });
        const session = await res.json();
        hide('proModal');
        showToast('🇨🇦 Pro access unlocked! (Test Mode — Stripe mock session active)', 'success');
        // Simulate Pro tier badge change
        document.getElementById('freeTierBtn')?.classList.remove('free-tier', 'active');
        document.getElementById('freeTierBtn')?.classList.add('pro-tier');
        if (document.getElementById('freeTierBtn')) {
          document.getElementById('freeTierBtn').textContent = '⭐ Pro Researcher';
        }
      } catch (err) {
        showToast('❌ Checkout failed. Please try again.', 'error');
      } finally {
        checkoutBtn.textContent = 'Checkout (Test Stripe)';
        checkoutBtn.disabled = false;
      }
    });
  }
}

/* ============================================================
   RENDER HELPERS
   ============================================================ */

function renderHeadlines(containerId, headlines) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!headlines || headlines.length === 0) {
    el.innerHTML = '<span class="headline-item">No headlines recorded.</span>';
    return;
  }
  el.innerHTML = headlines.map(h => {
    const sentiment = typeof h === 'object' ? h.sentiment : 'neutral';
    const text      = typeof h === 'object' ? h.text : h;
    const cls       = sentiment === 'positive' ? 'positive' : sentiment === 'negative' ? 'negative' : '';
    return `<div class="headline-item ${cls}">📰 ${text}</div>`;
  }).join('');
}

function renderHiddenPayload(aspects) {
  const el = document.getElementById('stageHiddenPayload');
  if (!el) return;
  if (!aspects || aspects.length === 0) {
    el.innerHTML = '<p class="text-data">No non-topical clauses detected.</p>';
    return;
  }
  el.innerHTML = aspects.map(a => `
    <div class="hidden-aspect-item">
      <strong>${a.clause || 'Unknown Clause'}</strong>: ${a.subject || ''}
      <p class="text-data">${a.description || ''}</p>
    </div>
  `).join('');
}

function renderTagList(listId, tags) {
  const el = document.getElementById(listId);
  if (!el) return;
  if (!tags || tags.length === 0) {
    el.innerHTML = '<li>No data available.</li>';
    return;
  }
  el.innerHTML = tags.map(tag => `<li>🏷️ ${tag}</li>`).join('');
}

/* ============================================================
   DOM UTILITIES
   ============================================================ */

function setEl(id, text, opts = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  if (opts.className) el.className = opts.className;
}

function show(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

function hide(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function vibeClass(vibe) {
  if (!vibe) return '';
  return vibe.toLowerCase() === 'supportive' ? 'supportive' : 'critical';
}

function truncate(str, max) {
  if (!str) return '';
  return str.length <= max ? str : str.slice(0, max) + '…';
}

/* ============================================================
   TOAST NOTIFICATIONS
   ============================================================ */
function showToast(message, type = 'info') {
  // Remove any existing toast
  document.querySelectorAll('.cc-toast').forEach(t => t.remove());

  const toast = document.createElement('div');
  toast.className = 'cc-toast';
  toast.textContent = message;

  const bg = type === 'success' ? '#0D5CA6'
           : type === 'error'   ? '#C8102E'
           : '#1E293B';

  Object.assign(toast.style, {
    position: 'fixed',
    bottom: '32px',
    left: '50%',
    transform: 'translateX(-50%)',
    background: bg,
    color: '#FFF',
    padding: '12px 24px',
    borderRadius: '8px',
    fontFamily: 'Outfit, sans-serif',
    fontWeight: '600',
    fontSize: '0.9rem',
    boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
    zIndex: '9999',
    opacity: '0',
    transition: 'opacity 0.3s ease'
  });

  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.style.opacity = '1'; });
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}
