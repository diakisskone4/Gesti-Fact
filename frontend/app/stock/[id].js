import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api, errorMessage } from '../../src/api';
import { editMovement, MovementForm, MovementRow, newMovement } from '../../src/components/StockMovements';
import { Button, Card, confirm, Empty, Loader, notify, Screen, SectionTitle } from '../../src/components/ui';
import { formatAmount, formatQuantity } from '../../src/format';
import { fetchCompany, useFocusFetch } from '../../src/hooks';
import { colors } from '../../src/theme';

export default function ProductDetail() {
  const { id } = useLocalSearchParams();
  const [form, setForm] = useState(null);

  const { data, loading, refreshing, refresh, reload, error } = useFocusFetch(async () => {
    const [product, movements, company] = await Promise.all([
      api.get(`/products/${id}/`).then((r) => r.data),
      api.get('/stock-movements/', { params: { product: id, page_size: 1000 } }).then((r) => r.data.results || r.data),
      fetchCompany(),
    ]);
    return { product, movements, currency: company.currency_code || 'FCFA' };
  }, [id]);

  if (loading && !data) return <Loader />;
  if (error && !data) {
    return (
      <Screen>
        <Empty icon="alert-circle-outline" title="Article introuvable" subtitle={errorMessage(error)} />
      </Screen>
    );
  }

  const { product: p, movements, currency } = data;
  const totalIn = movements.filter((m) => m.kind === 'in').reduce((s, m) => s + Number(m.quantity), 0);
  const totalOut = movements.filter((m) => m.kind === 'out').reduce((s, m) => s + Number(m.quantity), 0);

  const remove = async () => {
    const ok = await confirm('Supprimer cet article ?', `${p.name} et ses ${movements.length} mouvement(s) seront définitivement supprimés.`, 'Supprimer');
    if (!ok) return;
    try {
      await api.delete(`/products/${p.id}/`);
      router.back();
    } catch (e) {
      notify('Erreur', errorMessage(e));
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} maxWidth={900}>
      <Stack.Screen options={{ title: p.name }} />

      <View style={[styles.hero, p.is_low && { borderBottomColor: colors.danger }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroLabel}>{[p.reference, p.category].filter(Boolean).join(' · ') || 'Article'}</Text>
          <Text style={styles.heroName}>{p.name}</Text>
          <Text style={styles.heroLabel}>
            Achat : {formatAmount(p.purchase_price, currency)} · Vente : {formatAmount(p.sale_price, currency)}
          </Text>
        </View>
        <View style={styles.heroQty}>
          <Text style={[styles.heroQtyValue, p.is_low && { color: '#FCA5A5' }]}>{formatQuantity(p.quantity)}</Text>
          <Text style={styles.heroLabel}>{p.unit} en stock</Text>
        </View>
      </View>

      {p.is_low ? (
        <Card style={styles.alert}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            ⚠ Stock bas : {formatQuantity(p.quantity)} {p.unit} (seuil d'alerte : {formatQuantity(p.alert_threshold)})
          </Text>
        </Card>
      ) : null}

      <View style={styles.summary}>
        <Card style={styles.sumCard}><Text style={styles.sumLabel}>Total entrées</Text><Text style={[styles.sumValue, { color: colors.success }]}>+{formatQuantity(totalIn)}</Text></Card>
        <Card style={styles.sumCard}><Text style={styles.sumLabel}>Total sorties</Text><Text style={[styles.sumValue, { color: colors.danger }]}>−{formatQuantity(totalOut)}</Text></Card>
        <Card style={styles.sumCard}><Text style={styles.sumLabel}>Valeur (achat)</Text><Text style={styles.sumValue} numberOfLines={1} adjustsFontSizeToFit>{formatAmount(p.stock_value, currency)}</Text></Card>
      </View>

      <View style={styles.toolbar}>
        <Button icon="arrow-down-circle-outline" title="Entrée de stock" style={{ backgroundColor: colors.success, borderColor: colors.success }} onPress={() => setForm(newMovement(p, 'in'))} />
        <Button icon="arrow-up-circle-outline" title="Sortie de stock" variant="danger" onPress={() => setForm(newMovement(p, 'out'))} />
        <Button icon="trash-outline" title="Supprimer l'article" variant="ghost" onPress={remove} />
      </View>

      {form && (
        <MovementForm
          value={form}
          onChange={setForm}
          product={p}
          onCancel={() => setForm(null)}
          onSaved={() => { setForm(null); reload(); }}
        />
      )}

      <SectionTitle>Historique des mouvements</SectionTitle>
      <Card padded={false}>
        {movements.length ? (
          movements.map((m, i) => (
            <MovementRow
              key={m.id}
              movement={m}
              currency={currency}
              last={i === movements.length - 1}
              onEdit={(mv) => setForm(editMovement(mv))}
              onDeleted={reload}
            />
          ))
        ) : (
          <Empty icon="swap-vertical-outline" title="Aucun mouvement" subtitle="Enregistrez une entrée pour alimenter le stock." />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12,
    backgroundColor: colors.primary, borderRadius: 16, padding: 18, marginBottom: 12,
    borderBottomWidth: 4, borderBottomColor: colors.gold,
  },
  heroLabel: { color: '#C8D3E1', fontSize: 13 },
  heroName: { color: '#fff', fontSize: 22, fontWeight: '900', marginVertical: 4 },
  heroQty: { alignItems: 'flex-end' },
  heroQtyValue: { color: '#fff', fontSize: 34, fontWeight: '900' },
  alert: { backgroundColor: colors.dangerSoft, borderColor: '#F3C4C4', marginBottom: 12 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  sumCard: { flex: 1, minWidth: 110 },
  sumLabel: { color: colors.muted, fontSize: 13 },
  sumValue: { fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 2 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
});
