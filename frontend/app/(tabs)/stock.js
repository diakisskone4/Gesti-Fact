import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, errorMessage } from '../../src/api';
import { editMovement, MovementForm, MovementRow, newMovement } from '../../src/components/StockMovements';
import { Button, Card, Chip, confirm, Empty, Input, Loader, notify, Screen, SectionTitle, StatCard } from '../../src/components/ui';
import { formatAmount, formatQuantity, parseNumber } from '../../src/format';
import { fetchCompany, useFocusFetch } from '../../src/hooks';
import { colors } from '../../src/theme';

const EMPTY_PRODUCT = {
  name: '', reference: '', category: '', unit: 'pièce', purchase_price: '', sale_price: '', alert_threshold: '',
};

const list = (r) => r.data.results || r.data;

export default function Stock() {
  const [tab, setTab] = useState('products'); // products | movements
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [kind, setKind] = useState('');
  const [productForm, setProductForm] = useState(null);
  const [movementForm, setMovementForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const { data, loading, refreshing, refresh, reload } = useFocusFetch(async () => {
    const params = { search: search || undefined, page_size: 500 };
    const [products, movements, stats, company] = await Promise.all([
      api.get('/products/', { params: { ...params, low: lowOnly ? 1 : undefined } }).then(list),
      tab === 'movements'
        ? api.get('/stock-movements/', { params: { ...params, kind: kind || undefined } }).then(list)
        : Promise.resolve(null),
      api.get('/products/stats/').then((r) => r.data),
      fetchCompany(),
    ]);
    return { products, movements, stats, currency: company.currency_code || 'FCFA' };
  }, [search, lowOnly, tab, kind]);

  const currency = data?.currency || 'FCFA';
  const stats = data?.stats || {};
  const setP = (key) => (value) => setProductForm((f) => ({ ...f, [key]: value }));

  const saveProduct = async () => {
    if (!productForm.name.trim()) return notify("La désignation de l'article est obligatoire.");
    const payload = {
      name: productForm.name.trim(),
      reference: productForm.reference.trim(),
      category: productForm.category.trim(),
      unit: productForm.unit.trim() || 'pièce',
      purchase_price: parseNumber(productForm.purchase_price),
      sale_price: parseNumber(productForm.sale_price),
      alert_threshold: parseNumber(productForm.alert_threshold),
    };
    setSaving(true);
    try {
      if (productForm.id) await api.patch(`/products/${productForm.id}/`, payload);
      else {
        const { data: created } = await api.post('/products/', payload);
        const initial = parseNumber(productForm.initial_quantity);
        if (initial > 0) {
          await api.post('/stock-movements/', { product: created.id, kind: 'in', quantity: initial, note: 'Stock initial' });
        }
      }
      setProductForm(null);
      reload();
    } catch (e) {
      notify('Erreur', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const removeProduct = async (p) => {
    const ok = await confirm(
      'Supprimer cet article ?',
      `${p.name} et ses ${p.movement_count} mouvement(s) de stock seront définitivement supprimés.`,
      'Supprimer',
    );
    if (!ok) return;
    try {
      await api.delete(`/products/${p.id}/`);
      reload();
    } catch (e) {
      notify('Erreur', errorMessage(e));
    }
  };

  const editProduct = (p) => {
    setMovementForm(null);
    setProductForm({
      ...p,
      purchase_price: String(Number(p.purchase_price)),
      sale_price: String(Number(p.sale_price)),
      alert_threshold: String(Number(p.alert_threshold)),
    });
  };

  const openMovement = (form) => {
    setProductForm(null);
    setMovementForm(form);
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={styles.stats}>
        <StatCard icon="cube-outline" label="Articles" value={String(stats.products ?? 0)} />
        <StatCard icon="wallet-outline" label="Valeur du stock" value={formatAmount(stats.stock_value, currency)} accent={colors.gold} hint="au prix d'achat" />
        <StatCard icon="warning-outline" label="Stock bas" value={String(stats.low ?? 0)} accent={colors.danger} hint="sous le seuil d'alerte" />
        <StatCard icon="swap-vertical-outline" label="Ce mois-ci" value={`${stats.month_in ?? 0} / ${stats.month_out ?? 0}`} accent={colors.success} hint="entrées / sorties" />
      </View>

      <View style={styles.toolbar}>
        <Button small icon="add-circle-outline" title="Nouvel article" onPress={() => { setMovementForm(null); setProductForm({ ...EMPTY_PRODUCT, initial_quantity: '' }); }} />
        <Button small variant="outline" icon="arrow-down-circle-outline" title="Entrée" onPress={() => openMovement(newMovement(null, 'in'))} />
        <Button small variant="outline" icon="arrow-up-circle-outline" title="Sortie" onPress={() => openMovement(newMovement(null, 'out'))} />
      </View>

      {productForm && (
        <Card style={{ marginBottom: 14 }}>
          <SectionTitle>{productForm.id ? "Modifier l'article" : 'Nouvel article'}</SectionTitle>
          <Input label="Désignation *" value={productForm.name} onChangeText={setP('name')} placeholder="Ex. : Ciment CPJ 45" />
          <View style={styles.grid}>
            <Input style={styles.cell} label="Référence" value={productForm.reference} onChangeText={setP('reference')} />
            <Input style={styles.cell} label="Catégorie" value={productForm.category} onChangeText={setP('category')} />
            <Input style={styles.cell} label="Unité" value={productForm.unit} onChangeText={setP('unit')} placeholder="pièce, sac, kg, litre…" />
          </View>
          <View style={styles.grid}>
            <Input style={styles.cell} label={`Prix d'achat (${currency})`} value={productForm.purchase_price} onChangeText={setP('purchase_price')} keyboardType="decimal-pad" placeholder="0" />
            <Input style={styles.cell} label={`Prix de vente (${currency})`} value={productForm.sale_price} onChangeText={setP('sale_price')} keyboardType="decimal-pad" placeholder="0" />
            <Input style={styles.cell} label="Seuil d'alerte" value={productForm.alert_threshold} onChangeText={setP('alert_threshold')} keyboardType="decimal-pad" placeholder="0" />
          </View>
          {!productForm.id ? (
            <Input label="Stock initial (optionnel)" value={productForm.initial_quantity} onChangeText={setP('initial_quantity')} keyboardType="decimal-pad" placeholder="0" />
          ) : (
            <Text style={styles.note}>
              La quantité en stock ({formatQuantity(productForm.quantity)} {productForm.unit}) se modifie uniquement par des entrées et sorties.
            </Text>
          )}
          <View style={styles.actions}>
            <Button variant="outline" title="Annuler" onPress={() => setProductForm(null)} />
            <Button title="Enregistrer" icon="checkmark" onPress={saveProduct} loading={saving} />
          </View>
        </Card>
      )}

      {movementForm && (
        <MovementForm
          value={movementForm}
          onChange={setMovementForm}
          products={data?.products || []}
          onCancel={() => setMovementForm(null)}
          onSaved={() => { setMovementForm(null); reload(); }}
        />
      )}

      <View style={styles.tabs}>
        <Chip label="Articles" active={tab === 'products'} onPress={() => setTab('products')} />
        <Chip label="Historique des mouvements" active={tab === 'movements'} onPress={() => setTab('movements')} />
      </View>

      <View style={styles.filters}>
        <Input style={{ flex: 1, minWidth: 200, marginBottom: 0 }} placeholder={tab === 'products' ? 'Rechercher un article…' : 'Rechercher (article, motif)…'} value={search} onChangeText={setSearch} />
        {tab === 'products' ? (
          <Chip label="Stock bas" active={lowOnly} onPress={() => setLowOnly((v) => !v)} />
        ) : (
          <>
            <Chip label="Tout" active={!kind} onPress={() => setKind('')} />
            <Chip label="Entrées" active={kind === 'in'} onPress={() => setKind('in')} />
            <Chip label="Sorties" active={kind === 'out'} onPress={() => setKind('out')} />
          </>
        )}
      </View>

      {loading && !data ? (
        <Loader />
      ) : tab === 'products' ? (
        <Card padded={false}>
          {data?.products?.length ? (
            data.products.map((p, i) => (
              <Pressable key={p.id} onPress={() => router.push(`/stock/${p.id}`)} style={[styles.row, i < data.products.length - 1 && styles.border]}>
                <View style={[styles.qty, p.is_low && styles.qtyLow]}>
                  <Text style={[styles.qtyValue, p.is_low && { color: colors.danger }]} numberOfLines={1} adjustsFontSizeToFit>
                    {formatQuantity(p.quantity)}
                  </Text>
                  <Text style={styles.qtyUnit} numberOfLines={1}>{p.unit}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[p.reference, p.category, `Vente : ${formatAmount(p.sale_price, currency)}`].filter(Boolean).join(' · ')}
                  </Text>
                  {p.is_low ? <Text style={styles.low}>⚠ Stock bas (seuil : {formatQuantity(p.alert_threshold)})</Text> : null}
                </View>
                <Pressable onPress={() => openMovement(newMovement(p, 'in'))} hitSlop={6} style={styles.action}>
                  <Ionicons name="add-circle-outline" size={24} color={colors.success} />
                </Pressable>
                <Pressable onPress={() => openMovement(newMovement(p, 'out'))} hitSlop={6} style={styles.action}>
                  <Ionicons name="remove-circle-outline" size={24} color={colors.danger} />
                </Pressable>
                <Pressable onPress={() => editProduct(p)} hitSlop={6} style={styles.action}>
                  <Ionicons name="create-outline" size={20} color={colors.primary} />
                </Pressable>
                <Pressable onPress={() => removeProduct(p)} hitSlop={6} style={styles.action}>
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              </Pressable>
            ))
          ) : (
            <Empty icon="cube-outline" title={lowOnly ? 'Aucun article en stock bas' : 'Aucun article'} subtitle="Ajoutez vos articles puis enregistrez les entrées et sorties de stock." />
          )}
        </Card>
      ) : (
        <Card padded={false}>
          {data?.movements?.length ? (
            data.movements.map((m, i) => (
              <MovementRow
                key={m.id}
                movement={m}
                showProduct
                currency={currency}
                last={i === data.movements.length - 1}
                onEdit={(mv) => openMovement(editMovement(mv))}
                onDeleted={reload}
              />
            ))
          ) : (
            <Empty icon="swap-vertical-outline" title="Aucun mouvement" subtitle="Les entrées et sorties de stock apparaîtront ici." />
          )}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flex: 1, minWidth: 150 },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  note: { color: colors.muted, fontSize: 13, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  border: { borderBottomWidth: 1, borderBottomColor: colors.line },
  qty: { width: 58, height: 50, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  qtyLow: { backgroundColor: colors.dangerSoft },
  qtyValue: { fontWeight: '900', fontSize: 16, color: colors.primary },
  qtyUnit: { fontSize: 10, color: colors.muted },
  name: { fontWeight: '800', color: colors.ink },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  low: { color: colors.danger, fontSize: 12, fontWeight: '700', marginTop: 2 },
  action: { padding: 4 },
});
