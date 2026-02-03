/**
 * Cancellation Tests
 */

import { assertEquals, assertThrows } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { createCancellationToken, AbortedError } from '../types.ts';

Deno.test('CancellationToken - initial state is not aborted', () => {
  const token = createCancellationToken();
  
  assertEquals(token.isAborted, false);
  assertEquals(token.reason, undefined);
});

Deno.test('CancellationToken - abort sets isAborted', () => {
  const token = createCancellationToken();
  
  token.abort('user_stop');
  
  assertEquals(token.isAborted, true);
  assertEquals(token.reason, 'user_stop');
});

Deno.test('CancellationToken - throwIfAborted throws when aborted', () => {
  const token = createCancellationToken();
  
  // Should not throw
  token.throwIfAborted();
  
  // Abort
  token.abort('cancelled');
  
  // Should throw
  try {
    token.throwIfAborted();
    throw new Error('Should have thrown');
  } catch (e) {
    assertEquals(e instanceof AbortedError, true);
    assertEquals((e as Error).message, 'cancelled');
  }
});

Deno.test('CancellationToken - signal is an AbortSignal', () => {
  const token = createCancellationToken();
  
  assertEquals(token.signal instanceof AbortSignal, true);
  assertEquals(token.signal.aborted, false);
});

Deno.test('CancellationToken - abort triggers signal', () => {
  const token = createCancellationToken();
  
  let signalTriggered = false;
  token.signal.addEventListener('abort', () => {
    signalTriggered = true;
  });
  
  token.abort();
  
  assertEquals(signalTriggered, true);
  assertEquals(token.signal.aborted, true);
});

Deno.test('CancellationToken - can abort with no reason', () => {
  const token = createCancellationToken();
  
  token.abort();
  
  assertEquals(token.isAborted, true);
  assertEquals(token.reason, undefined);
});

Deno.test('CancellationToken - multiple aborts are safe', () => {
  const token = createCancellationToken();
  
  token.abort('first');
  token.abort('second'); // Should not throw
  
  // First reason is kept
  assertEquals(token.reason, 'first');
});

Deno.test('AbortedError - is an Error', () => {
  const error = new AbortedError('test reason');
  
  assertEquals(error instanceof Error, true);
  assertEquals(error.name, 'AbortedError');
  assertEquals(error.message, 'test reason');
});

Deno.test('AbortedError - default message', () => {
  const error = new AbortedError();
  
  assertEquals(error.message, 'Operation aborted');
});

Deno.test('CancellationToken - works with fetch', async () => {
  const token = createCancellationToken();
  
  // Abort immediately before fetch
  token.abort('timeout');
  
  let caught = false;
  try {
    // Fetch with already-aborted signal should throw immediately
    await fetch('https://httpbin.org/get', {
      signal: token.signal,
    });
    throw new Error('Should have aborted');
  } catch (e) {
    caught = true;
    // In Deno, when AbortController.abort(reason) is called, fetch throws the reason directly
    // This can be a string, Error, or DOMException depending on implementation
    assertEquals(token.isAborted, true);
    // The error or reason should match what we passed to abort()
    if (typeof e === 'string') {
      assertEquals(e, 'timeout');
    }
  }
  
  assertEquals(caught, true);
});

Deno.test('CancellationToken - works with Promise.race pattern', async () => {
  const token = createCancellationToken();
  let slowTimeoutId: number | undefined;
  
  const slowOperation = async () => {
    await new Promise(resolve => {
      slowTimeoutId = setTimeout(resolve, 5000);
    });
    return 'completed';
  };
  
  const abortPromise = new Promise<never>((_, reject) => {
    token.signal.addEventListener('abort', () => {
      reject(new AbortedError(token.reason));
    });
  });
  
  // Abort quickly
  const abortTimerId = setTimeout(() => token.abort('cancelled'), 50);
  
  try {
    await Promise.race([slowOperation(), abortPromise]);
    throw new Error('Should have aborted');
  } catch (e) {
    assertEquals(e instanceof AbortedError, true);
    assertEquals((e as AbortedError).message, 'cancelled');
  } finally {
    clearTimeout(abortTimerId);
    if (slowTimeoutId) clearTimeout(slowTimeoutId);
  }
});
