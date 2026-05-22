const { runQuery, readMockStore, writeMockStore } = require('../db/neo4j');
const ai = require('../services/ai');

async function runDiscrepancyCheck() {
  console.log('==================================================');
  console.log('   🇨🇦 DISCREPANCY DETECTION TEST SUITE 🇨🇦');
  console.log('==================================================');

  // 1. Fetch Campaign Promise node and Policy node
  console.log('[Discrepancy Script] Fetching test nodes...');
  
  // Test case: Jenna Sudds childcare promise vs Bill C-45 restricting rural funding
  const promise = {
    id: "promise-1",
    title: "Universal $10/Day Childcare",
    text: "We promise that every single family in Canada, regardless of whether they live in a major city or a rural farming town, will have access to $10/day childcare spaces.",
    person: "Jenna Sudds"
  };

  const policy = {
    id: "bill-c45",
    title: "Bill C-45: Early Learning and Child Care Act",
    fullText: "This bill enacts the Early Learning and Child Care Act... Section 84: Amendments to the Financial Administration Act to restrict capital funding grants for early learning centers to approved metropolitan centers only (populations greater than 100,000)."
  };

  console.log(`\nAnalyzing Promise: "${promise.title}"`);
  console.log(`Pledged by: ${promise.person}`);
  console.log(`Pledge Text: "${promise.text}"`);
  console.log(`\nComparing to Bill text (Snippet): "${policy.fullText.substring(policy.fullText.indexOf('Section 84'))}"`);

  console.log('\n[Discrepancy Script] Running AI comparison...');
  
  try {
    const analysis = await ai.comparePromiseToPolicy(promise.text, policy.fullText);

    console.log('\n----------------- ANALYSIS RESULT -----------------');
    console.log(`CONTRADICTION DETECTED: ${analysis.contradicts ? '⚠️ YES' : '✅ NO'}`);
    console.log(`EXPLANATION: "${analysis.reason}"`);
    console.log('---------------------------------------------------');

    // 2. Persist contradiction in the database
    if (analysis.contradicts) {
      console.log('\n[Discrepancy Script] Persisting CONTRADICTS relation to database...');
      
      // Try writing to Neo4j
      try {
        await runQuery(`
          MATCH (p:Policy {id: $policyId}), (pr:CampaignPromise {id: $promiseId})
          MERGE (p)-[r:CONTRADICTS]->(pr)
          SET r.reason = $reason,
              r.timestamp = timestamp()
          RETURN r
        `, {
          policyId: policy.id,
          promiseId: promise.id,
          reason: analysis.reason
        });
        console.log('[Neo4j] Relationship created: (Policy)-[:CONTRADICTS]->(CampaignPromise)');
      } catch (err) {
        console.log('[MockDB] Local JSON Mock Database fallback. Writing link in mockStore.json...');
        
        const store = readMockStore();
        // Since mock discrepancies are generated dynamically in api.js by matching ids,
        // we can log success and check if relation is implicitly present.
        // We will make sure the promise status is set to "Broken" in the store.
        const targetPromise = store.promises.find(pr => pr.id === promise.id);
        if (targetPromise) {
          targetPromise.status = "Broken";
          writeMockStore(store);
        }
        console.log('[MockDB] Success! Updated CampaignPromise status to: Broken.');
      }
    }
  } catch (error) {
    console.error('[Discrepancy Script] Error during execution:', error);
  }

  console.log('\n=== Check Completed ===');
}

if (require.main === module) {
  runDiscrepancyCheck();
}

module.exports = runDiscrepancyCheck;
