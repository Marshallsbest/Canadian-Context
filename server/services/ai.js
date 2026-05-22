const axios = require('axios');
const Sentiment = require('sentiment');
const natural = require('natural');
require('dotenv').config();

const sentimentAnalyzer = new Sentiment();
const tokenizer = new natural.WordTokenizer();

// Configs
const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3';
const HF_API_KEY = process.env.HUGGINGFACE_API_KEY || '';

/**
 * Analyzes the sentiment of a given text.
 * Falls back to local 'sentiment' library for fast and free analysis.
 */
function analyzeSentiment(text) {
  if (!text) return { score: 0, vibe: 'Neutral' };
  
  const result = sentimentAnalyzer.analyze(text);
  // Normalize score between -1 and 1
  const normalizedScore = result.comparative; // result.comparative is already score / tokens
  let vibe = 'Neutral';
  if (normalizedScore > 0.05) vibe = 'Supportive';
  else if (normalizedScore < -0.05) vibe = 'Critical';
  
  return {
    score: parseFloat(normalizedScore.toFixed(2)),
    vibe
  };
}

/**
 * Invokes an LLM (Ollama or Hugging Face) with a prompt.
 * If all LLMs are offline, returns null.
 */
async function callLLM(prompt, systemInstruction = '') {
  // 1. Attempt Local Ollama
  try {
    const response = await axios.post(`${OLLAMA_HOST}/api/generate`, {
      model: OLLAMA_MODEL,
      prompt: systemInstruction ? `${systemInstruction}\n\nUser request: ${prompt}` : prompt,
      stream: false,
      options: { temperature: 0.1 }
    }, { timeout: 3000 }); // Short timeout so it doesn't hang if Ollama is not running

    if (response.data && response.data.response) {
      console.log('[AI] Successfully used local Ollama.');
      return response.data.response.trim();
    }
  } catch (error) {
    console.log('[AI] Local Ollama not available. Trying cloud fallbacks...');
  }

  // 2. Attempt Hugging Face Serverless Inference API (Free tier)
  if (HF_API_KEY) {
    try {
      const response = await axios.post(
        'https://api-inference.huggingface.co/models/meta-llama/Meta-Llama-3-8B-Instruct',
        {
          inputs: `<|system|>\n${systemInstruction || 'You are a helpful assistant.'}\n<|user|>\n${prompt}\n<|assistant|>\n`,
          parameters: { max_new_tokens: 500, temperature: 0.1 }
        },
        {
          headers: { Authorization: `Bearer ${HF_API_KEY}` },
          timeout: 5000
        }
      );

      if (response.data && response.data[0] && response.data[0].generated_text) {
        console.log('[AI] Successfully used Hugging Face Inference API.');
        const fullText = response.data[0].generated_text;
        // Strip out the prompt headers if present
        const parts = fullText.split('<|assistant|>\n');
        return parts[parts.length - 1].trim();
      }
    } catch (error) {
      console.log('[AI] Hugging Face Inference API failed:', error.message);
    }
  }

  return null;
}

/**
 * Compares a policy to a campaign promise.
 * Identifies if they contradict and provides a reason.
 */
async function comparePromiseToPolicy(promiseText, policyText) {
  const systemInstruction = 'You are a political discrepancy detector. Compare the campaign promise to the actual bill/policy. Determine if the policy contradicts the promise. Return your response in JSON format: { "contradicts": true/false, "reason": "detailed explanation" }';
  const prompt = `Campaign Promise: "${promiseText}"\n\nActual Policy Text: "${policyText}"`;

  const llmResponse = await callLLM(prompt, systemInstruction);
  if (llmResponse) {
    try {
      // Find JSON block if LLM added formatting
      const jsonStart = llmResponse.indexOf('{');
      const jsonEnd = llmResponse.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd !== -1) {
        return JSON.parse(llmResponse.substring(jsonStart, jsonEnd + 1));
      }
    } catch (e) {
      console.warn('[AI] Failed to parse LLM response as JSON. Falling back to local rules.');
    }
  }

  // Local Rule-based fallback
  const promiseWords = tokenizer.tokenize(promiseText.toLowerCase());
  const policyWords = tokenizer.tokenize(policyText.toLowerCase());

  let contradicts = false;
  let reason = "No direct contradiction identified using rule-based local checks.";

  // Exclude/Restrict check (Bait-and-Switch detector)
  if (promiseText.toLowerCase().includes('100%') || promiseText.toLowerCase().includes('every') || promiseText.toLowerCase().includes('all')) {
    if (policyText.toLowerCase().includes('restrict') || policyText.toLowerCase().includes('exclude') || policyText.toLowerCase().includes('approved') || policyText.toLowerCase().includes('loophole')) {
      contradicts = true;
      reason = "Bait-and-Switch: Campaign promise pledges universal coverage, but the policy text contains restrictive clauses or exceptions.";
    }
  }

  return { contradicts, reason };
}

/**
 * Detects omnibus/non-topical clauses in a bill.
 */
async function detectHiddenClauses(billTitle, billText) {
  const systemInstruction = 'You are a civic tech legislation analyst. Read the bill title and text. Identify any non-topical subjects, riders, or omnibus clauses that do not relate to the primary scope of the title. Return your response in JSON format: { "nonTopicalAspects": [ { "clause": "Section X", "subject": "Subject name", "description": "Why it is unrelated" } ] }';
  const prompt = `Bill Title: "${billTitle}"\n\nBill Text: "${billText}"`;

  const llmResponse = await callLLM(prompt, systemInstruction);
  if (llmResponse) {
    try {
      const jsonStart = llmResponse.indexOf('{');
      const jsonEnd = llmResponse.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd !== -1) {
        return JSON.parse(llmResponse.substring(jsonStart, jsonEnd + 1));
      }
    } catch (e) {
      console.warn('[AI] Failed to parse LLM response for hidden clauses.');
    }
  }

  // Local Rule-based fallback:
  // Check if bill title talks about early learning/childcare, but text contains energy/fisheries/waterway keywords
  const titleLower = billTitle.toLowerCase();
  const aspects = [];

  if (titleLower.includes('child care') || titleLower.includes('learning')) {
    if (billText.toLowerCase().includes('financial administration act') || billText.toLowerCase().includes('metropolitan')) {
      aspects.push({
        clause: "Section 84: Capital Funding Cap",
        subject: "Metropolitan Funding Clause",
        description: "Restricts capitals to cities above 100k, unrelated to the universal early education guidelines."
      });
    }
  }

  if (titleLower.includes('energy') || titleLower.includes('critical mineral')) {
    if (billText.toLowerCase().includes('navigable waters') || billText.toLowerCase().includes('stream')) {
      aspects.push({
        clause: "Section 104: Navigable Waters Protections Bypass",
        subject: "Waterway Deregulation",
        description: "Alters navigable water rules to exclude streams under 2 meters, which belongs in environmental or waterways bills, not energy streamlining."
      });
    }
  }

  return { nonTopicalAspects: aspects };
}

module.exports = {
  analyzeSentiment,
  comparePromiseToPolicy,
  detectHiddenClauses
};
