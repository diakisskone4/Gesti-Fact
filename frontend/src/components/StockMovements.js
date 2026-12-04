import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, errorMessage } from '../api';
import { formatAmount, formatDate, formatQuantity, parseNumber, todayISO } from '../format';
import { colors } from '../theme';
import { Button, Card, Chip, confirm, Input, notify, SectionTitle } from './ui';

export const KIND = {
  in: { label: 'Entrée', icon: 'arrow-down-circle', color: colors.success, bg: colors.successSoft, sign: '+' },
  out: { label: 'Sortie', icon: 'arrow-up-circle', color: colors.danger, bg: colors.dangerSoft, sign: '−' },
};

/** Valeurs initiales d'un formulaire de mouvement (nouveau ou modification). */
export function newMovement(product, kind = 'in') {
  return {
    product: product?.id ?? null,
    kind,
    quantity: '',
    unit_price: '',
    date: todayISO(),
    note: '',
  };
}

export function editMovement(m) {
  return {
    id: m.id,
    product: m.product,
    kind: m.kind,
    quantity: String(Number(m.quantity)),
    unit_price: String(Number(m.unit_price)),
    date: m.date,
    note: m.note || '',
  };
}

/**
 * Formulaire d'entrée / sortie de stock.
 * `products` (optionnel) : liste pour choisir l'article quand il n'est pas imposé.
 */
export function MovementForm({ value, onChange, onSaved, onCancel, product, products }) {
  const [saving, setSaving] = useState(false);
  const set = (key) => (v) => onChange({ ...value, [key]: v });
  const current = product || products?.find((p) => p.id === value.product);
  const defaultPrice = current ? (value.kind === 'in' ? current.purchase_price : current.sale_price) : null;

  const save = async () => {
    if (!value.product) return notify("Choisissez l'article.");
    const quantity = parseNumber(value.quantity);
    if (quantity <= 0) return notify('La quantité doit être supérieure à 0.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return notify('Date invalide (format AAAA-MM-JJ).');
    const payload = {
      product: value.product,
      kind: value.kind,
      quantity,
      date: value.date,
      note: value.note.trim(),
    };
    if (String(value.unit_price).trim() !== '') payload.unit_price = parseNumber(value.unit_price);
    else if (value.id) payload.unit_price = 0;
    setSaving(true);
    try {
      if (value.id) await api.patch(`/stock-movements/${value.id}/`, payload);
      else await api.post('/stock-movements/', payload);
      onSaved?.();
    } catch (e) {
      notify('Enregistrement impossible', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ marginBottom: 14, borderColor: KIND[value.kind].color, borderWidth: 1.5 }}>
      <SectionTitle>{value.id ? 'Modifier le mouvement' : 'Nouveau mouvement de stock'}</SectionTitle>

      <View style={styles.kindRow}>
        {Object.entries(KIND).map(([key, k]) => (
          <Pressable
            key={key}
            onPress={() => set('kind')(key)}
            style={[styles.kindBtn, value.kind === key && { backgroundColor: k.color, borderColor: k.color }]}
          >
            <Ionicons name={k.icon} size={18} color={value.kind === key ? '#fff' : k.color} />
            <Text style={[styles.kindText, { color: value.kind === key ? '#fff' : k.color }]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>

      {products && !product ? (
        <View style={{ marginBottom: 12 }}>
          <Text style={styles.label}>Article *</Text>
          <View style={styles.chips}>
            {products.map((p) => (
              <Chip key={p.id} label={p.name} active={value.product === p.id} onPress={() => set('product')(p.id)} />
            ))}
          </View>
        </View>
      ) : null}

      {current ? (
        <Text style={styles.hint}>
          Stock actuel : <Text style={{ fontWeight: '800' }}>{formatQuantity(current.quantity)} {current.unit}</Text>
        </Text>
      ) : null}

      <View style={styles.grid}>
        <Input style={styles.cell} label={`Quantité *${current ? ` (${current.unit})` : ''}`} value={value.quantity} onChangeText={set('quantity')} keyboardType="decimal-pad" placeholder="0" />
        <Input
          style={styles.cell}
          label={value.kind === 'in' ? "Prix unitaire d'achat" : 'Prix unitaire de vente'}
          value={value.unit_price}
          onChangeText={set('unit_price')}
          keyboardType="decimal-pad"
          placeholder={defaultPrice != null ? `${formatAmount(defaultPrice)} (par défaut)` : '0'}
        />
        <Input style={styles.cell} label="Date" value={value.date} onChangeText={set('date')} placeholder="AAAA-MM-JJ" />
      </View>
      <Input
        label="Motif / observation"
        value={value.note}
        onChangeText={set('note')}
        placeholder={value.kind === 'in' ? 'Ex. : achat fournisseur, retour client…' : 'Ex. : vente, casse, usage interne…'}
      />

      <View style={styles.actions}>
        <Button variant="outline" title="Annuler" onPress={onCancel} />
        <Button title="Enregistrer" icon="checkmark" onPress={save} loading={saving} />
      </View>
    </Card>
  );
}

/** Ligne de l'historique des mouvements, avec modifier / supprimer. */
export function MovementRow({ movement: m, last, showProduct, currency, onEdit, onDeleted }) {
  const k = KIND[m.kind];

  const remove = async () => {
    const ok = await confirm(
      'Supprimer ce mouvement ?',
      `${k.label} de ${formatQuantity(m.quantity)} ${m.product_unit} (${m.product_name}) du ${formatDate(m.date)}. Le stock sera recalculé.`,
      'Supprimer',
    );
    if (!ok) return;
    try {
      await api.delete(`/stock-movements/${m.id}/`);
      onDeleted?.();
    } catch (e) {
      notify('Suppression impossible', errorMessage(e));
    }
  };

  return (
    <View style={[styles.row, !last && styles.border]}>
      <View style={[styles.icon, { backgroundColor: k.bg }]}>
        <Ionicons name={k.icon} size={22} color={k.color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {showProduct ? m.product_name : k.label}
          <Text style={{ color: k.color }}>  {k.sign}{formatQuantity(m.quantity)} {m.product_unit}</Text>
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[formatDate(m.date), showProduct ? k.label : null, Number(m.unit_price) ? formatAmount(m.amount, currency) : null, m.note]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Pressable onPress={() => onEdit?.(m)} hitSlop={8} style={styles.action}>
        <Ionicons name="create-outline" size={20} color={colors.primary} />
      </Pressable>
      <Pressable onPress={remove} hitSlop={8} style={styles.action}>
        <Ionicons name="trash-outline" size={20} color={colors.danger} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  kindBtn: {
    flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff',
  },
  kindText: { fontWeight: '700', fontSize: 15 },
  label: { fontSize: 13, fontWeight: '600', color: colors.ink, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flex: 1, minWidth: 150 },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  border: { borderBottomWidth: 1, borderBottomColor: colors.line },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '800', color: colors.ink },
  meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  action: { padding: 6 },
});
