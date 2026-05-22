const neo4j = require('neo4j-driver');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const MOCK_STORE_PATH = path.join(__dirname, 'mockStore.json');

let driver = null;
let useMock = false;

// Attempt to connect to Neo4j
if (process.env.NEO4J_URI && process.env.NEO4J_URI !== 'bolt://localhost:7687') {
  try {
    driver = neo4j.driver(
      process.env.NEO4J_URI,
      neo4j.auth.basic(process.env.NEO4J_USER || 'neo4j', process.env.NEO4J_PASSWORD || '')
    );
    console.log(`[Neo4j] Driver initialized targeting: ${process.env.NEO4J_URI}`);
  } catch (error) {
    console.warn('[Neo4j] Initial connection failed. Falling back to local JSON MockStore.', error.message);
    useMock = true;
  }
} else {
  console.log('[Neo4j] No remote credentials or local defaults found. Running in Mock Database mode.');
  useMock = true;
}

// Read mock store helper
function readMockStore() {
  try {
    const rawData = fs.readFileSync(MOCK_STORE_PATH, 'utf8');
    return JSON.parse(rawData);
  } catch (err) {
    console.error('[MockStore] Error reading store file:', err);
    return { policies: [], promises: [], evidence: [], omissions: [], users: [] };
  }
}

// Write mock store helper
function writeMockStore(data) {
  try {
    fs.writeFileSync(MOCK_STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[MockStore] Error writing store file:', err);
  }
}

/**
 * Runs a query either via Neo4j or intercepts it and queries the JSON MockStore.
 * Provides a database-agnostic interface returning arrays of objects.
 */
async function runQuery(cypher, params = {}) {
  if (!useMock && driver) {
    const session = driver.session();
    try {
      const result = await session.run(cypher, params);
      return result.records.map(record => {
        const obj = {};
        record.keys.forEach(key => {
          const val = record.get(key);
          // Convert Neo4j integers if necessary
          if (neo4j.isInt(val)) {
            obj[key] = val.toNumber();
          } else if (val && typeof val === 'object' && val.properties) {
            obj[key] = val.properties; // Return plain properties for nodes
          } else {
            obj[key] = val;
          }
        });
        return obj;
      });
    } catch (error) {
      console.error('[Neo4j] Runtime query error. Falling back to MockStore for this request.', error.message);
      // Fall through to mock logic
    } finally {
      await session.close();
    }
  }

  // --- MOCK DATABASE FALLBACK LAYER ---
  const store = readMockStore();
  const normalizedCypher = cypher.toUpperCase();

  // 1. Get all policies
  if (normalizedCypher.includes('MATCH (P:POLICY)') || normalizedCypher.includes('MATCH (P:FEDERALPOLICY)')) {
    return store.policies.map(p => ({ p }));
  }

  // 2. Get specific policy details with evidence and omissions
  if (normalizedCypher.includes('MATCH (P:POLICY {ID: $ID})') || normalizedCypher.includes('POLICY WHERE P.ID = $ID')) {
    const id = params.id;
    const policy = store.policies.find(p => p.id === id);
    if (!policy) return [];
    
    const policyEvidence = store.evidence.filter(e => e.policyId === id);
    const policyOmission = store.omissions.find(o => o.policyId === id) || null;
    
    return [{
      p: policy,
      evidence: policyEvidence,
      omission: policyOmission
    }];
  }

  // 3. Get all discrepancies (CONTRADICTS relation)
  if (normalizedCypher.includes('CONTRADICTS') || normalizedCypher.includes('DISCREPANCIES')) {
    const discrepancies = [];
    store.policies.forEach(p => {
      // Find promises that are contradicted by this policy
      // In mock, we link them by verifying matching topics or explicit relations
      store.promises.forEach(pr => {
        if (p.id === 'bill-c45' && pr.id === 'promise-1') {
          discrepancies.push({
            policy: p,
            promise: pr,
            reason: "Policy contains Section 84 restricting capitals to cities > 100k, contradicting the promise of rural coverage."
          });
        }
        if (p.id === 'bill-c69' && pr.id === 'promise-2') {
          discrepancies.push({
            policy: p,
            promise: pr,
            reason: "Policy contains Section 104 removing waterway protections, contradicting restoration promises."
          });
        }
      });
    });
    return discrepancies;
  }

  // 4. Update user reputation score / submit edit
  if (normalizedCypher.includes('SET U.REPUTATIONSCORE') || normalizedCypher.includes('REPUTATION')) {
    const { username, scoreDelta } = params;
    let user = store.users.find(u => u.username === username);
    if (!user) {
      user = { username, reputationScore: 10, verified: false };
      store.users.push(user);
    }
    user.reputationScore = Math.max(0, user.reputationScore + (scoreDelta || 0));
    writeMockStore(store);
    return [{ u: user }];
  }

  // 5. Default empty array
  return [];
}

module.exports = {
  driver,
  runQuery,
  readMockStore,
  writeMockStore
};
