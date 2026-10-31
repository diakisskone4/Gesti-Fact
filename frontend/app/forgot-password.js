import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { api, errorMessage } from '../src/api';
import { useAuth } from '../src/auth';
import AuthShell from '../src/components/AuthShell';
import { Button, Input } from '../src/components/ui';
import { colors } from '../src/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { setRecoveryCode } = useAuth();
  const [form, setForm] = useState({ email: '', recovery_code: '', new_password: '', confirm: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    if (!form.email || !form.recovery_code || !form.new_password) {
      return setError('Renseignez votre email, votre code de récupération et le nouveau mot de passe.');
    }
    if (form.new_password !== form.confirm) return setError('Les deux mots de passe ne correspondent pas.');
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/password-reset/', {
        email: form.email.trim().toLowerCase(),
        recovery_code: form.recovery_code.trim(),
        new_password: form.new_password,
      });
      // Le code utilisé est désactivé : on affiche le nouveau, puis retour à la connexion
      setRecoveryCode({ code: data.recovery_code, email: form.email.trim().toLowerCase() });
      router.replace('/login');
    } catch (e) {
      setError(errorMessage(e, 'Réinitialisation impossible.'));
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Mot de passe oublié" subtitle="Utilisez votre code de récupération pour choisir un nouveau mot de passe">
      <Input label="Email du compte" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Input
        label="Code de récupération"
        placeholder="XXXX-XXXX-XXXX"
        value={form.recovery_code}
        onChangeText={(v) => set('recovery_code')(v.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Input label="Nouveau mot de passe (6 caractères min.)" value={form.new_password} onChangeText={set('new_password')} secureTextEntry />
      <Input label="Confirmer le mot de passe" value={form.confirm} onChangeText={set('confirm')} secureTextEntry onSubmitEditing={submit} />
      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Button title="Changer le mot de passe" icon="key-outline" onPress={submit} loading={loading} />
      <View style={{ backgroundColor: colors.soft, borderRadius: 10, padding: 12, marginTop: 16 }}>
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
          Le code de récupération vous a été donné à la création du compte (et peut être régénéré dans Paramètres).
          Code perdu ? Demandez à un administrateur (espace Développeur) de vous en générer un nouveau.
        </Text>
      </View>
      <Text style={{ textAlign: 'center', marginTop: 18, color: colors.muted }}>
        <Link href="/login" style={{ color: colors.primary, fontWeight: '700' }}>Retour à la connexion</Link>
      </Text>
    </AuthShell>
  );
}
