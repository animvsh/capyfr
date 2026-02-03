/**
 * CAPY STRESS TEST SUITE
 * Comprehensive load testing for the lead discovery platform
 */

const API_URL = Deno.env.get('API_URL') || 'http://localhost:8001';

interface TestResult {
  name: string;
  success: boolean;
  duration: number;
  leadsFound: number;
  error?: string;
  warnings?: string[];
}

interface StressTestReport {
  timestamp: string;
  totalTests: number;
  passed: number;
  failed: number;
  totalDuration: number;
  avgResponseTime: number;
  maxResponseTime: number;
  minResponseTime: number;
  totalLeadsFound: number;
  results: TestResult[];
  concurrencyResults: ConcurrencyResult[];
  failures: FailureReport[];
}

interface ConcurrencyResult {
  concurrency: number;
  avgResponseTime: number;
  successRate: number;
  totalLeads: number;
}

interface FailureReport {
  query: string;
  error: string;
  timestamp: string;
}

// ============= Test Queries =============

const BUSINESS_QUERIES = [
  'plumbers in Miami',
  'restaurants in Austin, Texas',
  'dentists in NYC',
  'lawyers in San Francisco',
  'electricians in Denver',
  'auto repair in Phoenix',
  'salons in Seattle',
  'gyms in Chicago',
  'coffee shops in Portland',
  'accountants in Boston',
];

const PEOPLE_QUERIES = [
  'find CEOs at tech startups in San Francisco',
  'founders of AI companies in New York',
  'CTOs in fintech industry',
  'marketing directors in Austin',
  'sales managers at SaaS companies',
  'restaurant owners in Miami',
  'startup founders in Silicon Valley',
  'VPs of Engineering in Seattle',
];

const CAMPAIGN_QUERIES = [
  'find leads for solar panel installation in California',
  'B2B software buyers in Texas',
  'small business owners who need accounting services',
  'restaurant owners looking for POS systems',
  'dentists who need marketing help',
];

const EDGE_CASE_QUERIES = [
  '', // Empty query
  'a', // Single character
  'plumbers', // No location
  'in Miami', // No business type
  '!@#$%^&*()', // Special characters
  'plumbers in NonExistentCity12345',
  'xyzabc123 in Miami', // Nonsense business type
  'plumbers in Miami, FL, USA, North America, Earth', // Over-specified location
];

// ============= Test Functions =============

async function makeRequest(query: string, timeout = 30000): Promise<TestResult> {
  const startTime = Date.now();
  const testName = query || '(empty query)';
  
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: query,
        sessionId: `stress-test-${Date.now()}`,
        userId: 'stress-test',
      }),
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    const duration = Date.now() - startTime;
    
    if (!response.ok) {
      return {
        name: testName,
        success: false,
        duration,
        leadsFound: 0,
        error: `HTTP ${response.status}: ${response.statusText}`,
      };
    }
    
    const data = await response.json();
    
    return {
      name: testName,
      success: data.success !== false,
      duration,
      leadsFound: data.data?.leads?.length || 0,
      warnings: data.data?.warnings,
      error: data.error,
    };
  } catch (error) {
    return {
      name: testName,
      success: false,
      duration: Date.now() - startTime,
      leadsFound: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runSequentialTests(queries: string[], label: string): Promise<TestResult[]> {
  console.log(`\n📋 Running ${label} (${queries.length} queries sequentially)...`);
  const results: TestResult[] = [];
  
  for (const query of queries) {
    process.stdout.write(`  Testing: "${query.substring(0, 40)}..."`.padEnd(50));
    const result = await makeRequest(query);
    results.push(result);
    
    const status = result.success ? '✅' : '❌';
    const leads = result.leadsFound > 0 ? `${result.leadsFound} leads` : 'no leads';
    console.log(`${status} ${result.duration}ms (${leads})`);
  }
  
  return results;
}

async function runConcurrentTests(queries: string[], concurrency: number): Promise<ConcurrencyResult> {
  console.log(`\n🔄 Running ${queries.length} queries with concurrency ${concurrency}...`);
  
  const startTime = Date.now();
  const results: TestResult[] = [];
  
  // Process in batches
  for (let i = 0; i < queries.length; i += concurrency) {
    const batch = queries.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(q => makeRequest(q)));
    results.push(...batchResults);
    
    const batchNum = Math.floor(i / concurrency) + 1;
    const totalBatches = Math.ceil(queries.length / concurrency);
    const successCount = batchResults.filter(r => r.success).length;
    console.log(`  Batch ${batchNum}/${totalBatches}: ${successCount}/${batch.length} succeeded`);
  }
  
  const totalDuration = Date.now() - startTime;
  const successCount = results.filter(r => r.success).length;
  const avgResponseTime = results.reduce((sum, r) => sum + r.duration, 0) / results.length;
  const totalLeads = results.reduce((sum, r) => sum + r.leadsFound, 0);
  
  return {
    concurrency,
    avgResponseTime: Math.round(avgResponseTime),
    successRate: (successCount / results.length) * 100,
    totalLeads,
  };
}

async function testRapidFireMessages(count: number): Promise<TestResult[]> {
  console.log(`\n⚡ Rapid-fire test: ${count} messages in quick succession...`);
  
  const queries = Array(count).fill(null).map((_, i) => 
    BUSINESS_QUERIES[i % BUSINESS_QUERIES.length]
  );
  
  const startTime = Date.now();
  const promises = queries.map((q, i) => 
    new Promise<TestResult>(resolve => {
      // Stagger requests slightly to simulate real rapid typing
      setTimeout(async () => {
        const result = await makeRequest(q, 45000);
        resolve(result);
      }, i * 100); // 100ms between requests
    })
  );
  
  const results = await Promise.all(promises);
  const totalDuration = Date.now() - startTime;
  
  const successCount = results.filter(r => r.success).length;
  console.log(`  Completed in ${totalDuration}ms: ${successCount}/${count} succeeded`);
  
  return results;
}

async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/health`);
    const data = await response.json();
    console.log('\n🏥 Health Check:');
    console.log(`  Status: ${data.status}`);
    console.log(`  Available sources: ${data.sources?.join(', ') || 'none'}`);
    console.log(`  Capabilities: ${data.capabilities?.join(', ') || 'none'}`);
    if (data.warnings?.length > 0) {
      console.log(`  ⚠️ Warnings: ${data.warnings.join('; ')}`);
    }
    return data.status === 'healthy';
  } catch (error) {
    console.log(`  ❌ Health check failed: ${error}`);
    return false;
  }
}

// ============= Main Test Runner =============

async function runStressTests(): Promise<StressTestReport> {
  console.log('═══════════════════════════════════════════════════════');
  console.log('           CAPY STRESS TEST SUITE');
  console.log(`           API: ${API_URL}`);
  console.log(`           Time: ${new Date().toISOString()}`);
  console.log('═══════════════════════════════════════════════════════');
  
  const allResults: TestResult[] = [];
  const concurrencyResults: ConcurrencyResult[] = [];
  const failures: FailureReport[] = [];
  
  // Health check
  const isHealthy = await checkHealth();
  if (!isHealthy) {
    console.log('\n❌ API is not healthy. Some tests may fail.');
  }
  
  // 1. Sequential business queries
  const businessResults = await runSequentialTests(BUSINESS_QUERIES, 'Business Queries');
  allResults.push(...businessResults);
  
  // 2. Sequential people queries
  const peopleResults = await runSequentialTests(PEOPLE_QUERIES, 'People/Role Queries');
  allResults.push(...peopleResults);
  
  // 3. Campaign queries
  const campaignResults = await runSequentialTests(CAMPAIGN_QUERIES, 'Campaign Queries');
  allResults.push(...campaignResults);
  
  // 4. Edge cases
  const edgeCaseResults = await runSequentialTests(EDGE_CASE_QUERIES, 'Edge Case Queries');
  allResults.push(...edgeCaseResults);
  
  // 5. Concurrency tests
  console.log('\n📊 CONCURRENCY TESTS');
  console.log('─'.repeat(50));
  
  for (const concurrency of [2, 5, 10]) {
    const testQueries = [...BUSINESS_QUERIES.slice(0, 5), ...PEOPLE_QUERIES.slice(0, 5)];
    const result = await runConcurrentTests(testQueries, concurrency);
    concurrencyResults.push(result);
  }
  
  // 6. Rapid-fire test
  console.log('\n📊 RAPID-FIRE TEST');
  console.log('─'.repeat(50));
  const rapidResults = await testRapidFireMessages(20);
  allResults.push(...rapidResults);
  
  // Collect failures
  for (const result of allResults) {
    if (!result.success) {
      failures.push({
        query: result.name,
        error: result.error || 'Unknown error',
        timestamp: new Date().toISOString(),
      });
    }
  }
  
  // Calculate stats
  const durations = allResults.map(r => r.duration);
  const passed = allResults.filter(r => r.success).length;
  
  const report: StressTestReport = {
    timestamp: new Date().toISOString(),
    totalTests: allResults.length,
    passed,
    failed: allResults.length - passed,
    totalDuration: durations.reduce((a, b) => a + b, 0),
    avgResponseTime: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length),
    maxResponseTime: Math.max(...durations),
    minResponseTime: Math.min(...durations),
    totalLeadsFound: allResults.reduce((sum, r) => sum + r.leadsFound, 0),
    results: allResults,
    concurrencyResults,
    failures,
  };
  
  return report;
}

function printReport(report: StressTestReport) {
  console.log('\n');
  console.log('═══════════════════════════════════════════════════════');
  console.log('                    TEST REPORT');
  console.log('═══════════════════════════════════════════════════════');
  
  console.log('\n📈 SUMMARY');
  console.log('─'.repeat(50));
  console.log(`  Total Tests:      ${report.totalTests}`);
  console.log(`  Passed:           ${report.passed} (${((report.passed / report.totalTests) * 100).toFixed(1)}%)`);
  console.log(`  Failed:           ${report.failed}`);
  console.log(`  Total Leads:      ${report.totalLeadsFound}`);
  
  console.log('\n⏱️  PERFORMANCE');
  console.log('─'.repeat(50));
  console.log(`  Avg Response:     ${report.avgResponseTime}ms`);
  console.log(`  Min Response:     ${report.minResponseTime}ms`);
  console.log(`  Max Response:     ${report.maxResponseTime}ms`);
  console.log(`  Total Duration:   ${(report.totalDuration / 1000).toFixed(1)}s`);
  
  console.log('\n🔄 CONCURRENCY RESULTS');
  console.log('─'.repeat(50));
  for (const cr of report.concurrencyResults) {
    console.log(`  Concurrency ${cr.concurrency}:`);
    console.log(`    Avg Response: ${cr.avgResponseTime}ms`);
    console.log(`    Success Rate: ${cr.successRate.toFixed(1)}%`);
    console.log(`    Total Leads:  ${cr.totalLeads}`);
  }
  
  if (report.failures.length > 0) {
    console.log('\n❌ FAILURES');
    console.log('─'.repeat(50));
    for (const failure of report.failures.slice(0, 10)) {
      console.log(`  Query: "${failure.query}"`);
      console.log(`  Error: ${failure.error}`);
      console.log('');
    }
    if (report.failures.length > 10) {
      console.log(`  ... and ${report.failures.length - 10} more failures`);
    }
  }
  
  // Test result breakdown by category
  console.log('\n📊 RESULTS BY QUERY TYPE');
  console.log('─'.repeat(50));
  
  const businessResults = report.results.filter(r => 
    BUSINESS_QUERIES.some(q => r.name.includes(q.split(' ')[0]))
  );
  const peopleResults = report.results.filter(r => 
    r.name.toLowerCase().includes('ceo') || 
    r.name.toLowerCase().includes('founder') ||
    r.name.toLowerCase().includes('cto') ||
    r.name.toLowerCase().includes('director')
  );
  
  const calcStats = (results: TestResult[]) => {
    const success = results.filter(r => r.success).length;
    const avgLeads = results.reduce((s, r) => s + r.leadsFound, 0) / results.length;
    return { success, total: results.length, avgLeads: avgLeads.toFixed(1) };
  };
  
  if (businessResults.length > 0) {
    const stats = calcStats(businessResults);
    console.log(`  Business Searches: ${stats.success}/${stats.total} passed, avg ${stats.avgLeads} leads`);
  }
  
  if (peopleResults.length > 0) {
    const stats = calcStats(peopleResults);
    console.log(`  People Searches:   ${stats.success}/${stats.total} passed, avg ${stats.avgLeads} leads`);
  }
  
  console.log('\n═══════════════════════════════════════════════════════');
  
  // Final verdict
  const passRate = (report.passed / report.totalTests) * 100;
  if (passRate >= 90) {
    console.log('✅ STRESS TEST PASSED - System is production-ready');
  } else if (passRate >= 70) {
    console.log('⚠️ STRESS TEST PARTIAL - Some issues need attention');
  } else {
    console.log('❌ STRESS TEST FAILED - System needs fixes before production');
  }
  console.log('═══════════════════════════════════════════════════════\n');
}

// ============= Run Tests =============

const report = await runStressTests();
printReport(report);

// Save report to file
const reportPath = './tests/stress-test-report.json';
await Deno.writeTextFile(reportPath, JSON.stringify(report, null, 2));
console.log(`📄 Full report saved to ${reportPath}`);
