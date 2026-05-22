const express = require('express');
const router = express.Router();
const db = require('../db/neo4j');
const ai = require('../services/ai');

// 1. Get all policies (Timeline Data)
router.get('/policies', async (req, res) => {
  try {
    const policies = await db.runQuery('MATCH (p:Policy) RETURN p');
    
    // If no data returned from Neo4j (empty or not seeded yet), read directly from mockStore
    if (policies.length === 0) {
      const store = db.readMockStore();
      return res.json(store.policies);
    }
    
    res.json(policies.map(item => item.p));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Get Before & After Context for a Specific Policy
router.get('/policy/:id/context', async (req, res) => {
  const { id } = req.params;
  try {
    const results = await db.runQuery('MATCH (p:Policy {id: $id}) RETURN p', { id });
    
    let policy = null;
    let evidence = [];
    let omission = null;

    if (results.length > 0) {
      policy = results[0].p;
      // Get related evidence
      const evResult = await db.runQuery('MATCH (p:Policy {id: $id})-[:IGNORES]->(e:Evidence) RETURN e', { id });
      evidence = evResult.map(item => item.e);
      // Get related omissions (mock-up or direct query)
      const omissionResult = await db.runQuery('MATCH (o:Omission {policyId: $id}) RETURN o', { id });
      omission = omissionResult.length > 0 ? omissionResult[0].o : null;
    } else {
      // Mock fallback
      const store = db.readMockStore();
      policy = store.policies.find(p => p.id === id);
      evidence = store.evidence.filter(e => e.policyId === id);
      omission = store.omissions.find(o => o.policyId === id) || null;
    }

    if (!policy) {
      return res.status(404).json({ error: "Policy not found" });
    }

    // Dynamic prompt comparison via our AI Service (Ollama / Cloud / Rule fallback)
    // Compare promise (if exists) vs policy text
    const store = db.readMockStore();
    const relatedPromise = store.promises.find(pr => pr.topic === policy.topic || (policy.id === 'bill-c45' && pr.id === 'promise-1') || (policy.id === 'bill-c69' && pr.id === 'promise-2'));
    
    let discrepancyReport = null;
    if (relatedPromise) {
      const comparison = await ai.comparePromiseToPolicy(relatedPromise.text, policy.fullText);
      discrepancyReport = {
        promise: relatedPromise,
        contradicts: comparison.contradicts,
        reason: comparison.reason
      };
    }

    // Dynamic Hidden aspect detection
    const hiddenClauses = await ai.detectHiddenClauses(policy.title, policy.fullText);

    // Extract structured headline arrays for the front-end
    const headlinesBefore = (policy.sentimentBefore?.mediaCoverage || []).map(h => ({
      text: h.headline,
      sentiment: h.score > 0.1 ? 'positive' : h.score < -0.1 ? 'negative' : 'neutral'
    }));
    const headlinesAfter = (policy.sentimentAfter?.mediaCoverage || []).map(h => ({
      text: h.headline,
      sentiment: h.score > 0.1 ? 'positive' : h.score < -0.1 ? 'negative' : 'neutral'
    }));

    // Hansard and news topics from the linked omission record
    const linkedOmission = omission || store.omissions.find(o => o.policyId === id);
    const hansardTopics = linkedOmission?.hansardMentions || [];
    const newsTopics    = linkedOmission?.mediaMentions   || [];

    // Campaign promise from the matched promise record
    const campaignPromise = relatedPromise ? relatedPromise.text : policy.summary;

    res.json({
      policy: {
        ...policy,
        headlinesBefore,
        headlinesAfter,
        hansardTopics,
        newsTopics,
        campaignPromise
      },
      evidence,
      omission: linkedOmission,
      discrepancyReport,
      hiddenAspects: hiddenClauses.nonTopicalAspects || policy.nonTopicalAspects || []
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Get all discrepancies (Bait-and-Switch report)
router.get('/discrepancies', async (req, res) => {
  try {
    const discrepancies = await db.runQuery('MATCH (p:Policy)-[r:CONTRADICTS]->(pr:CampaignPromise) RETURN p as policy, pr as promise, r.reason as reason');
    
    if (discrepancies.length === 0) {
      // Mock data
      const store = db.readMockStore();
      const mockDiscrepancies = [
        {
          policy: store.policies.find(p => p.id === 'bill-c45'),
          promise: store.promises.find(pr => pr.id === 'promise-1'),
          reason: "Section 84 limits childcare capital grants to cities over 100k, excluding rural towns, contrary to the 'every family' promise."
        },
        {
          policy: store.policies.find(p => p.id === 'bill-c69'),
          promise: store.promises.find(pr => pr.id === 'promise-2'),
          reason: "Section 104 deregulates protection for rivers/streams under 2m crossing pipelines, violating the 'uncompromised waterway protection' pledge."
        }
      ];
      return res.json(mockDiscrepancies);
    }
    
    res.json(discrepancies);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Get Omissions report (Hansard vs Media)
router.get('/omissions', async (req, res) => {
  try {
    const store = db.readMockStore();
    res.json(store.omissions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Submit Reputation votes
router.post('/reputation/vote', async (req, res) => {
  const { username, voteType } = req.body; // voteType can be 'upvote' or 'downvote'
  if (!username) {
    return res.status(400).json({ error: "Username is required" });
  }

  const scoreDelta = voteType === 'upvote' ? 5 : -5;

  try {
    const result = await db.runQuery('MATCH (u:User {username: $username}) SET u.reputationScore = u.reputationScore + $scoreDelta RETURN u', {
      username,
      scoreDelta
    });
    
    if (result.length > 0) {
      return res.json({ success: true, user: result[0].u });
    }
    
    // In-memory update
    const store = db.readMockStore();
    let user = store.users.find(u => u.username === username);
    if (!user) {
      user = { username, reputationScore: 10, verified: false };
      store.users.push(user);
    }
    user.reputationScore = Math.max(0, user.reputationScore + scoreDelta);
    db.writeMockStore(store);

    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Simulate Stripe checkout session for Pro Researcher upgrade (Free tier compatible)
router.post('/stripe/checkout', async (req, res) => {
  const { planType } = req.body;
  try {
    // Generate a mock Stripe success URL or checkout link
    const mockSession = {
      id: "cs_test_" + Math.random().toString(36).substr(2, 9),
      url: "/success.html?session_id=mock_session_id",
      amount: planType === 'pro' ? 1500 : 0,
      currency: "cad",
      payment_status: "paid"
    };

    res.json({
      message: "Stripe checkout session initialized successfully (Test/Mock Mode)",
      session: mockSession
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
