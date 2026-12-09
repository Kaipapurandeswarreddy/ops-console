import React, { useState } from 'react';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Badge } from '@astryxdesign/core/Badge';
import { api, ApiError, setApiBase, setApiKey, getApiBase, getApiKey, resetApiBase, clearToken } from './api.js';
import { Aurora, sound } from './ui.jsx';
import * as I from './icons.jsx';

function Logo({ size = 42 }) {
  return (
    <span style={{
      display: 'inline-flex',
      width: size,
      height: size,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(140deg, hsl(var(--lg-hue) 95% 60%), hsl(calc(var(--lg-hue) + 28) 92% 52%))',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 20px -6px hsl(var(--lg-hue) 90% 50% / 0.7)'
    }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12h3l2-5 4 10 2-5h7" />
      </svg>
    </span>
  );
}

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Connection settings (discreetly hidden for developers)
  const [apiBase, setApiBaseState] = useState(getApiBase());
  const [apiKey, setApiKeyState] = useState(getApiKey());
  const [showServerConfig, setShowServerConfig] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!username.trim() || !password) {
      setError('Please enter your username and password.');
      return;
    }
    setBusy(true);
    setError('');
    if (showServerConfig) {
      setApiBase(apiBase.trim());
      setApiKey(apiKey.trim());
    }

    try {
      clearToken();

      const data = await api('/api/v2/admin/login', {
        method: 'POST',
        body: { username: username.trim(), password },
        apiKey: apiKey.trim(),
      });
      if (!data?.token) {
        setError('Login response did not include an authentication token.');
        return;
      }
      sound.play('success');
      onLogin(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed. Check your credentials and server connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="lg-root" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 16px' }}>
      <Aurora />
      <div className="lg-glass-thick" style={{
        width: 'min(450px, 100%)',
        padding: '32px 28px 24px',
        position: 'relative',
        zIndex: 1,
        borderRadius: 20,
        border: '1px solid var(--color-border)',
        boxShadow: '0 24px 60px -12px rgba(0,0,0,0.45)'
      }}>
        <VStack gap={4}>
          {/* Header */}
          <HStack gap={3} vAlign="center">
            <Logo />
            <VStack gap={0}>
              <HStack gap={2} vAlign="center">
                <Text weight="bold" style={{ letterSpacing: '-0.02em', fontSize: 19 }}>Ambigo</Text>
                <Badge label="Ops Console" variant="info" size="sm" />
              </HStack>
              <Text type="supporting" size="sm" style={{ fontSize: 12 }}>Emergency Medical Dispatch & Operations</Text>
            </VStack>
            <StackItem size="fill" />
            <Text type="code" size="sm" style={{ color: 'var(--color-text-disabled)', fontSize: 11 }}>v2.4</Text>
          </HStack>

          {/* ================= SIGN IN FORM ================= */}
          <form onSubmit={handleLogin}>
            <VStack gap={3.5}>
              <VStack gap={0.5}>
                <Text weight="semibold" style={{ fontSize: 16 }}>Welcome back</Text>
                <Text type="supporting" size="sm">Enter your administrator credentials to continue</Text>
              </VStack>

              <VStack gap={3}>
                <TextInput
                  label="Username or Email"
                  value={username}
                  onChange={setUsername}
                  hasAutoFocus
                  placeholder="e.g. admin or ops@ambigo.in"
                  size="lg"
                  width="100%"
                  autoComplete="username"
                  isRequired
                />

                <div style={{ position: 'relative' }}>
                  <TextInput
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={setPassword}
                    placeholder="••••••••"
                    size="lg"
                    width="100%"
                    autoComplete="current-password"
                    isRequired
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword((s) => !s)}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: 34,
                      background: 'none',
                      border: 0,
                      cursor: 'pointer',
                      color: 'var(--color-text-secondary)',
                      padding: 4,
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <I.IEyeOff size={18} /> : <I.IEye size={18} />}
                  </button>
                </div>
              </VStack>

              {error && (
                <div role="alert" style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'var(--color-background-error, rgba(239, 68, 68, 0.12))',
                  border: '1px solid var(--color-error, #ef4444)'
                }}>
                  <Text size="sm" style={{ color: 'var(--color-error, #ef4444)' }}>{error}</Text>
                </div>
              )}

              <Button
                label={busy ? 'Signing in…' : 'Sign in'}
                type="submit"
                variant="primary"
                size="lg"
                width="100%"
                isDisabled={busy || !username.trim() || !password}
              />

              <Text type="supporting" size="sm" style={{ textAlign: 'center', fontSize: 12 }}>
                Accounts are provisioned by an administrator under Staff &amp; Roles.
              </Text>
            </VStack>
          </form>

          {/* Server Connection Options */}
          <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12, marginTop: 4 }}>
            {showServerConfig ? (
              <VStack gap={2}>
                <TextInput label="API Endpoint URL" value={apiBase} onChange={setApiBaseState} placeholder="https://go-backend-1-7gdj.onrender.com" size="sm" width="100%" />
                <HStack gap={1} vAlign="center" wrap="wrap">
                  <Button
                    label="Render Cloud"
                    size="xs"
                    variant={apiBase.includes('onrender.com') ? 'primary' : 'secondary'}
                    onClick={() => {
                      const url = 'https://go-backend-1-7gdj.onrender.com';
                      setApiBaseState(url);
                      setApiBase(url);
                    }}
                  />
                  <Button
                    label="Localhost (8080)"
                    size="xs"
                    variant={apiBase.includes('localhost') ? 'primary' : 'secondary'}
                    onClick={() => {
                      const url = 'http://localhost:8080';
                      setApiBaseState(url);
                      setApiBase(url);
                    }}
                  />
                  <Button
                    label="Reset to .env"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      resetApiBase();
                      setApiBaseState(getApiBase());
                    }}
                  />
                </HStack>
                <TextInput label="Backend API Key" type="password" value={apiKey} onChange={setApiKeyState} placeholder="API Key" size="sm" width="100%" />
                <button
                  type="button"
                  onClick={() => setShowServerConfig(false)}
                  style={{ alignSelf: 'flex-start', background: 'none', border: 0, cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 11, textDecoration: 'underline' }}
                >
                  Hide server options
                </button>
              </VStack>
            ) : (
              <HStack hAlign="space-between" vAlign="center">
                <Text type="supporting" size="sm" style={{ fontSize: 11 }}>
                  Connecting to: <span style={{ color: 'var(--color-text-accent)', fontWeight: 600 }}>{apiBase}</span>
                </Text>
                <button
                  type="button"
                  onClick={() => setShowServerConfig(true)}
                  style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 11, textDecoration: 'underline' }}
                  title="Configure target server URL"
                >
                  Configure
                </button>
              </HStack>
            )}
          </div>
        </VStack>
      </div>
    </div>
  );
}
