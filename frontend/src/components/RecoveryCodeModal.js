import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../auth';
import { colors, shadow } from '../theme';
import { Button } from './ui';

/** Copie dans le presse-papiers (web / application de bureau). */
async function copyText(text) {
  if (Platform.OS === 'web' && navigator?.clipboard) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

/** Télécharge le code dans un fichier texte (web / application de bureau). */
function saveAsFile(code, email) {
  if (Platform.OS !== 'web') return;
  const content = [
    'Gesti-Fact — Code de récupération',
    '',
    `Compte : ${email || ''}`,
    `Code   : ${code}`,
    `Généré : ${new Date().toLocaleString('fr-FR')}`,
    '',
    'Ce code permet de choisir un nouveau mot de passe depuis « Mot de passe oublié ? ».',
    'Il ne peut servir qu\'une fois : un nouveau code est donné après chaque utilisation.',
    'Conservez ce fichier en lieu sûr.',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Gesti-Fact-code-de-recuperation.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Affiche le code de récupération une seule fois.
 * Le serveur ne conserve qu'une empreinte : l'utilisateur doit le noter.
 */
export default function RecoveryCodeModal() {
  const { recoveryCode, setRecoveryCode } = useAuth();
  const [copied, setCopied] = useState(false);
  if (!recoveryCode) return null;
  const { code, email } = recoveryCode;

  const close = () => {
    setCopied(false);
    setRecoveryCode(null);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name="key" size={26} color={colors.gold} />
          </View>
          <Text style={styles.title}>Votre code de récupération</Text>
          <Text style={styles.text}>
            Notez ce code et gardez-le en lieu sûr. En cas d'oubli du mot de passe, il vous permettra d'en choisir un
            nouveau depuis « Mot de passe oublié ? », même sans Internet.
          </Text>
          {email ? <Text style={styles.email}>{email}</Text> : null}
          <View style={styles.codeBox}>
            <Text style={styles.code} selectable>{code}</Text>
          </View>
          <Text style={styles.warning}>Il ne sera plus affiché ensuite.</Text>
          {Platform.OS === 'web' ? (
            <View style={styles.row}>
              <Button
                style={{ flex: 1 }}
                variant="outline"
                icon={copied ? 'checkmark-outline' : 'copy-outline'}
                title={copied ? 'Copié' : 'Copier'}
                onPress={async () => setCopied(await copyText(code).catch(() => false))}
              />
              <Button style={{ flex: 1 }} variant="outline" icon="download-outline" title="Enregistrer" onPress={() => saveAsFile(code, email)} />
            </View>
          ) : null}
          <Button title="J'ai noté mon code" icon="checkmark-circle-outline" onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 22, width: '100%', maxWidth: 440, ...shadow },
  icon: {
    width: 52, height: 52, borderRadius: 14, backgroundColor: colors.warningSoft,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 12,
  },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  text: { color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  email: { color: colors.ink, fontWeight: '600', textAlign: 'center', marginTop: 10 },
  codeBox: {
    marginTop: 14, paddingVertical: 16, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed',
    borderColor: colors.gold, backgroundColor: colors.primarySoft, alignItems: 'center',
  },
  code: {
    fontSize: 24, fontWeight: '900', color: colors.primary, letterSpacing: 2,
    fontFamily: Platform.select({ web: 'Consolas, "Courier New", monospace', ios: 'Menlo', default: 'monospace' }),
  },
  warning: { color: colors.warning, fontWeight: '600', textAlign: 'center', marginTop: 10, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
});
