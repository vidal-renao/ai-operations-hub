import { describe, expect, it } from 'vitest';
import { sslOptionFor } from '../ssl.js';

describe('sslOptionFor', () => {
  it('keeps TLS on by default', () => {
    expect(sslOptionFor('postgresql://u:p@db.example.com:6543/postgres')).toEqual({ rejectUnauthorized: false });
  });
  it('keeps TLS on for sslmode=require', () => {
    expect(sslOptionFor('postgresql://u@h/db?sslmode=require')).toEqual({ rejectUnauthorized: false });
  });
  it('disables TLS only for an explicit sslmode=disable', () => {
    expect(sslOptionFor('postgresql://postgres:postgres@localhost:5432/postgres?sslmode=disable')).toBe(false);
  });
  it('keeps TLS on for an unparseable URL', () => {
    expect(sslOptionFor('not a url')).toEqual({ rejectUnauthorized: false });
  });
});
