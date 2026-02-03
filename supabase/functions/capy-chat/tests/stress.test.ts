/**
 * Stress Tests for Capy Chat API
 * 
 * Run with: deno test --allow-net stress.test.ts
 */

const API_BASE = Deno.env.get('API_URL') || 'http://localhost:8001';

interface TestResult {
  query: string;
  success: boolean;
  duration: number;
  leadsCount: number;
  error?: string;
}

// Test queries for different scenarios
const TEST_QUERIES = [
  'plumbers in Miami',
  'dentists Austin TX',
  'restaurants in NYC',
  'lawyers in California',
  'electricians San Francisco',
  'salons in Los Angeles',
  'gyms in Seattle',
  'cafes in Portland',
  'mechanics in Denver',
  'contractors in Phoenix',
];

const CONCURRENT_QUERIES = [
  'plumbers in Miami',
  'dentists in Austin',
  'restaurants NYC',
  'lawyers LA',
  'cafes Seattle',
];

/**
 * Single query test
 */
async function testSingleQuery(query: string): Promise<TestResult> {
  const start = Date.now();
  
  try {
    const response = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: query,
        stream: false,
      }),
    });

    const data = await response.json();
    const duration = Date.now() - start;

    return {
      query,
      success: data.success !== false,
      duration,
      leadsCount: data.leads?.length || data.data?.leads?.length || 0,
      error: data.error,
    };
  } catch (error) {
    return {
      query,
      success: false,
      duration: Date.now() - start,
      leadsCount: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Test concurrent queries
 */
async function testConcurrentQueries(queries: string[]): Promise<TestResult[]> {
  console.log(`\n🔄 Running ${queries.length} concurrent queries...`);
  const start = Date.now();
  
  const results = await Promise.all(queries.map(testSingleQuery));
  
  const totalDuration = Date.now() - start;
  const successCount = results.filter(r => r.success).length;
  const avgDuration = results.reduce((sum, r) => sum + r.duration, 0) / results.length;
  const totalLeads = results.reduce((sum, r) => sum + r.leadsCount, 0);

  console.log(`\n📊 Concurrent Test Results:`);
  console.log(`   Total time: ${totalDuration}ms`);
  console.log(`   Success rate: ${successCount}/${queries.length} (${(successCount/queries.length*100).toFixed(1)}%)`);
  console.log(`   Avg response time: ${avgDuration.toFixed(0)}ms`);
  console.log(`   Total leads found: ${totalLeads}`);

  return results;
}

/**
 * Test rapid sequential queries
 */
async function testRapidSequential(count: number = 10): Promise<TestResult[]> {
  console.log(`\n⚡ Running ${count} rapid sequential queries...`);
  const results: TestResult[] = [];
  
  for (let i = 0; i < count; i++) {
    const query = TEST_QUERIES[i % TEST_QUERIES.length];
    console.log(`   [${i + 1}/${count}] ${query}`);
    const result = await testSingleQuery(query);
    results.push(result);
    console.log(`   → ${result.success ? '✓' : '✗'} ${result.duration}ms, ${result.leadsCount} leads`);
  }

  const successCount = results.filter(r => r.success).length;
  const avgDuration = results.reduce((sum, r) => sum + r.duration, 0) / results.length;

  console.log(`\n📊 Sequential Test Results:`);
  console.log(`   Success rate: ${successCount}/${count} (${(successCount/count*100).toFixed(1)}%)`);
  console.log(`   Avg response time: ${avgDuration.toFixed(0)}ms`);

  return results;
}

/**
 * Test streaming responses
 */
async function testStreaming(query: string): Promise<{ success: boolean; events: number; duration: number }> {
  console.log(`\n🌊 Testing streaming for: "${query}"`);
  const start = Date.now();
  let eventCount = 0;

  try {
    const response = await fetch(API_BASE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({
        message: query,
        stream: true,
      }),
    });

    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          eventCount++;
          const data = line.slice(6);
          if (data === '[DONE]') break;
        }
      }
    }

    const duration = Date.now() - start;
    console.log(`   ✓ Received ${eventCount} events in ${duration}ms`);

    return { success: true, events: eventCount, duration };
  } catch (error) {
    const duration = Date.now() - start;
    console.log(`   ✗ Failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    return { success: false, events: eventCount, duration };
  }
}

/**
 * Test health endpoint
 */
async function testHealth(): Promise<boolean> {
  console.log(`\n🏥 Testing health endpoint...`);
  
  try {
    const response = await fetch(`${API_BASE}/health`);
    const data = await response.json();
    
    console.log(`   Status: ${data.status}`);
    console.log(`   Sources: ${data.sources?.join(', ') || 'N/A'}`);
    console.log(`   Capabilities: ${data.capabilities?.join(', ') || 'N/A'}`);
    
    return data.status === 'healthy';
  } catch (error) {
    console.log(`   ✗ Health check failed: ${error instanceof Error ? error.message : 'Unknown'}`);
    return false;
  }
}

/**
 * Test edge cases
 */
async function testEdgeCases(): Promise<void> {
  console.log(`\n🔬 Testing edge cases...`);
  
  const edgeCases = [
    { query: '', desc: 'Empty query' },
    { query: '   ', desc: 'Whitespace only' },
    { query: 'a'.repeat(1000), desc: 'Very long query' },
    { query: '🚀🔥💻', desc: 'Emoji only' },
    { query: '<script>alert("xss")</script>', desc: 'XSS attempt' },
    { query: "'; DROP TABLE leads; --", desc: 'SQL injection' },
  ];

  for (const { query, desc } of edgeCases) {
    console.log(`   Testing: ${desc}`);
    const result = await testSingleQuery(query);
    console.log(`   → ${result.error ? `Error: ${result.error.slice(0, 50)}` : 'Handled gracefully'}`);
  }
}

/**
 * Run all stress tests
 */
async function runAllTests(): Promise<void> {
  console.log('╔══════════════════════════════════════╗');
  console.log('║     CAPY CHAT STRESS TEST SUITE      ║');
  console.log('╚══════════════════════════════════════╝');
  console.log(`\nAPI: ${API_BASE}`);
  console.log(`Time: ${new Date().toISOString()}`);

  // 1. Health check
  const healthy = await testHealth();
  if (!healthy) {
    console.log('\n⚠️  API not healthy, some tests may fail');
  }

  // 2. Single queries
  console.log('\n═══ SINGLE QUERY TESTS ═══');
  for (const query of TEST_QUERIES.slice(0, 3)) {
    const result = await testSingleQuery(query);
    console.log(`\n"${query}"`);
    console.log(`   ${result.success ? '✓' : '✗'} ${result.duration}ms, ${result.leadsCount} leads`);
    if (result.error) console.log(`   Error: ${result.error}`);
  }

  // 3. Concurrent queries
  console.log('\n═══ CONCURRENT QUERY TESTS ═══');
  await testConcurrentQueries(CONCURRENT_QUERIES);

  // 4. Rapid sequential
  console.log('\n═══ RAPID SEQUENTIAL TESTS ═══');
  await testRapidSequential(5);

  // 5. Streaming
  console.log('\n═══ STREAMING TESTS ═══');
  await testStreaming('plumbers in Miami');

  // 6. Edge cases
  console.log('\n═══ EDGE CASE TESTS ═══');
  await testEdgeCases();

  console.log('\n╔══════════════════════════════════════╗');
  console.log('║         STRESS TESTS COMPLETE        ║');
  console.log('╚══════════════════════════════════════╝');
}

// Run if executed directly
if (import.meta.main) {
  runAllTests();
}

// Export for test runner
export { testSingleQuery, testConcurrentQueries, testRapidSequential, testStreaming, testHealth, testEdgeCases };
