import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { API_URL, canChangeServer, normalizeServerUrl, saveServerUrl } from '../api';
import { colors } from '../theme';
import { Button, Input } from './ui';

/**
 * Adresse du serveur Gesti-Fact (application Android / iPhone installée).
 * Ex. : 192.168.1.10:8000 (PC sur le même Wi-Fi) ou https://mon-serveur.com
 */
export default function ServerSetting() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(API_URL);
  const [status, setStatus] = useState(null); // { ok, text }
  const [testing, setTesting] = useState(false);

  if (!canChangeServer) return null;

  const save = async () => {
    const url = normalizeServerUrl(value);
    setTesting(true);
    setStatus(null);
    try {
      // Le serveur répond 401 (non connecté) sur /auth/me/ : il est donc joignable
      await axios.get(`${url}/auth/me/`, { timeout: 8000 }).catch((e) => {
        if (!e.response) throw e;
      });
      const saved = await saveServerUrl(url);
      setValue(saved);
      setStatus({ ok: true, text: 'Serveur joignable, adresse enregistrée.' });
      setOpen(false);
    } catch {
      setStatus({ ok: false, text: `Serveur injoignable : ${url}` });
    } finally {
      setTesting(false);
    }
  };

  return (
    <View style={{ marginTop: 16 }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center' }}>
        <Ionicons name="server-outline" size={15} color={colors.muted} />
        <Text style={{ color: colors.muted, fontSize: 13 }} numberOfLines={1}>Serveur : {API_URL}</Text>
      </Pressable>
      {status && !open ? (
        <Text style={{ color: status.ok ? colors.success : colors.danger, fontSize: 12, textAlign: 'center', marginTop: 4 }}>{status.text}</Text>
      ) : null}
      {open ? (
        <View style={{ marginTop: 10 }}>
          <Input
            label="Adresse du serveur"
            value={value}
            onChangeText={setValue}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="192.168.1.10:8000 ou https://…"
          />
          {status && !status.ok ? <Text style={{ color: colors.danger, fontSize: 12, marginBottom: 8 }}>{status.text}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button small variant="outline" title="Annuler" onPress={() => setOpen(false)} />
            <Button small title="Tester et enregistrer" icon="checkmark" onPress={save} loading={testing} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
