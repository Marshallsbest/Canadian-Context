const { driver, runQuery, readMockStore } = require('./neo4j');
require('dotenv').config();

async function initDb() {
  console.log('=== CANADIAN CONTEXT APP: DATABASE INITIALIZATION ===');

  if (driver) {
    console.log('[Neo4j] Initializing indices, constraints, and seeding data...');
    const session = driver.session();
    try {
      // 1. Create Constraints
      console.log('[Neo4j] Setting up uniqueness constraints...');
      await session.run('CREATE CONSTRAINT unique_person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE');
      await session.run('CREATE CONSTRAINT unique_policy_id IF NOT EXISTS FOR (p:Policy) REQUIRE p.id IS UNIQUE');
      await session.run('CREATE CONSTRAINT unique_promise_id IF NOT EXISTS FOR (pr:CampaignPromise) REQUIRE pr.id IS UNIQUE');
      await session.run('CREATE CONSTRAINT unique_evidence_id IF NOT EXISTS FOR (e:Evidence) REQUIRE e.id IS UNIQUE');

      // 2. Clear Existing Data (Optional/Dev mode)
      console.log('[Neo4j] Cleaning dev schema...');
      await session.run('MATCH (n) DETACH DELETE n');

      // 3. Seed Mock data into Neo4j
      console.log('[Neo4j] Seeding nodes and relations from mockStore.json...');
      const store = readMockStore();

      // Seed Policies
      for (const policy of store.policies) {
        await session.run(`
          MERGE (p:Policy {id: $id})
          SET p.title = $title,
              p.billNumber = $billNumber,
              p.sponsor = $sponsor,
              p.ministry = $ministry,
              p.status = $status,
              p.alignment = $alignment,
              p.summary = $summary,
              p.fullText = $fullText,
              p.date = $date,
              p.sentimentBeforeScore = $sentimentBeforeScore,
              p.sentimentBeforeVibe = $sentimentBeforeVibe,
              p.sentimentAfterScore = $sentimentAfterScore,
              p.sentimentAfterVibe = $sentimentAfterVibe
        `, {
          id: policy.id,
          title: policy.title,
          billNumber: policy.billNumber,
          sponsor: policy.sponsor,
          ministry: policy.ministry,
          status: policy.status,
          alignment: policy.alignment,
          summary: policy.summary,
          fullText: policy.fullText,
          date: policy.date,
          sentimentBeforeScore: policy.sentimentBefore.score,
          sentimentBeforeVibe: policy.sentimentBefore.vibe,
          sentimentAfterScore: policy.sentimentAfter.score,
          sentimentAfterVibe: policy.sentimentAfter.vibe
        });

        // Seed NonTopicalAspects
        for (const aspect of policy.nonTopicalAspects || []) {
          await session.run(`
            MATCH (p:Policy {id: $policyId})
            MERGE (a:NonTopicalSubject {clause: $clause})
            SET a.subject = $subject,
                a.description = $description
            MERGE (p)-[:CONTAINS_HIDDEN_CLAUSE]->(a)
          `, {
            policyId: policy.id,
            clause: aspect.clause,
            subject: aspect.subject,
            description: aspect.description
          });
        }
      }

      // Seed Promises
      for (const promise of store.promises) {
        await session.run(`
          MERGE (pr:CampaignPromise {id: $id})
          SET pr.person = $person,
              pr.party = $party,
              pr.title = $title,
              pr.text = $text,
              pr.topic = $topic,
              pr.status = $status
        `, {
          id: promise.id,
          person: promise.person,
          party: promise.party,
          title: promise.title,
          text: promise.text,
          topic: promise.topic,
          status: promise.status
        });

        // Connect sponsor (Person) to Promise
        await session.run(`
          MERGE (pe:Person {name: $person})
          SET pe.party = $party
          WITH pe
          MATCH (pr:CampaignPromise {id: $id})
          MERGE (pe)-[:MADE_PROMISE]->(pr)
        `, {
          person: promise.person,
          party: promise.party,
          id: promise.id
        });
      }

      // Create CONTRADICTS relations based on mock links
      console.log('[Neo4j] Linking contradiction relationships...');
      await session.run(`
        MATCH (p:Policy {id: 'bill-c45'}), (pr:CampaignPromise {id: 'promise-1'})
        MERGE (p)-[:CONTRADICTS {reason: 'Restricts rural childcare funding'}]->(pr)
      `);
      await session.run(`
        MATCH (p:Policy {id: 'bill-c69'}), (pr:CampaignPromise {id: 'promise-2'})
        MERGE (p)-[:CONTRADICTS {reason: 'Removes waterway protections'}]->(pr)
      `);

      // Seed Evidence
      for (const ev of store.evidence) {
        await session.run(`
          MERGE (e:Evidence {id: $id})
          SET e.title = $title,
              e.source = $source,
              e.findings = $findings,
              e.type = $type,
              e.doi = $doi
          WITH e
          MATCH (p:Policy {id: $policyId})
          MERGE (p)-[:IGNORES]->(e)
        `, {
          id: ev.id,
          title: ev.title,
          source: ev.source,
          findings: ev.findings,
          type: ev.type,
          doi: ev.doi,
          policyId: ev.policyId
        });
      }

      // Seed Users
      for (const u of store.users) {
        await session.run(`
          MERGE (user:User {username: $username})
          SET user.reputationScore = $reputationScore,
              user.verified = $verified
        `, {
          username: u.username,
          reputationScore: u.reputationScore,
          verified: u.verified
        });
      }

      console.log('[Neo4j] Live database seeded successfully!');
    } catch (err) {
      console.error('[Neo4j] Seeding transaction failed:', err);
    } finally {
      await driver.close();
    }
  } else {
    console.log('[MockStore] In Mock Mode. Validating mockStore.json syntax...');
    try {
      const data = readMockStore();
      console.log(`[MockStore] Success! Loaded ${data.policies.length} policies, ${data.promises.length} promises, and ${data.users.length} contributors.`);
    } catch (err) {
      console.error('[MockStore] Mock data validation failed:', err);
    }
  }
}

if (require.main === module) {
  initDb();
}

module.exports = initDb;
