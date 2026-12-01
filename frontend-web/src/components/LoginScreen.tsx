'use client'

import { useState, type FormEvent } from 'react'
import { ApiError, api } from '../lib/api'

/** Entrada do console: login no auth-service, ou criação da conta de despacho no primeiro acesso. */
export function LoginScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password) {
      setError('Informe e-mail e senha.')
      return
    }
    if (mode === 'register' && password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'login') await api.login(email.trim(), password)
      else await api.register(email.trim(), password)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar. Tente de novo.')
      setBusy(false)
    }
  }

  return (
    <main className="rt-login">
      <form className="rt-login__card" onSubmit={submit} noValidate>
        <div className="rt-brand">
          <span className="rt-brand__mark" aria-hidden="true">R</span>
          <span className="rt-brand__name">Rastreio</span>
        </div>
        <div>
          <h1>{mode === 'login' ? 'Entrar no despacho' : 'Criar conta de despacho'}</h1>
          <p className="rt-muted">Acompanhe as entregas em andamento e atualize cada etapa.</p>
        </div>
        <div className="rt-field">
          <label htmlFor="login-email">E-mail</label>
          <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="rt-field">
          <label htmlFor="login-password">Senha</label>
          <input id="login-password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          {mode === 'register' && <span className="rt-field__hint">Pelo menos 8 caracteres.</span>}
        </div>
        {error && <p className="rt-form-error" role="alert">{error}</p>}
        <button type="submit" className="rt-btn rt-btn--primary rt-btn--block" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta e entrar'}
        </button>
        <p className="rt-login__switch">
          {mode === 'login' ? 'Primeiro acesso?' : 'Já tem conta?'}{' '}
          <button type="button" className="rt-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null) }}>
            {mode === 'login' ? 'Criar conta' : 'Entrar'}
          </button>
        </p>
      </form>
    </main>
  )
}
