import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveUploadUrl } from '../api/client';
import {
  accountsApi,
  categoriesApi,
  importExportApi,
  transactionsApi,
} from '../api/services';
import { CalculatorPad } from '../components/CalculatorPad';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  AccountItem,
  CategoryItem,
  TransactionItem,
  TransactionOwnership,
  TransactionType,
} from '../types/api';

const QUICK_TAGS = ['日常', '约会', '纪念日', '旅行', '囤货', '人情'];

/**
 * 极速记账与编辑弹窗页：
 * 支持支出/收入/转账、分类图标选择、账户选择、个人/共同归属、AA平账分摊、惊喜私密账单、小票拍照凭证及加减运算键盘
 */
export const RecordModalScreen: React.FC = () => {
  const colors = useAppTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const editingTx: TransactionItem | undefined = route.params?.editingTransaction;

  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);
  const user = useAuthStore((s) => s.user);

  const [type, setType] = useState<TransactionType>(
    editingTx?.type === 'REFUND' ? 'EXPENSE' : editingTx?.type || 'EXPENSE',
  );
  const [expression, setExpression] = useState(
    editingTx ? String(editingTx.amount) : '0',
  );
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);

  const [categoryId, setCategoryId] = useState<string>(
    editingTx?.categoryId || '',
  );
  const [accountId, setAccountId] = useState<string>(
    editingTx?.accountId || '',
  );
  const [targetAccountId, setTargetAccountId] = useState<string>(
    editingTx?.targetAccountId || '',
  );

  const [ownership, setOwnership] = useState<TransactionOwnership>(
    editingTx?.ownership || 'PERSONAL',
  );
  const [needAa, setNeedAa] = useState<boolean>(editingTx?.needAa ?? false);
  const [customShareStr, setCustomShareStr] = useState<string>(
    editingTx?.payerShareAmount !== null &&
      editingTx?.payerShareAmount !== undefined
      ? String(editingTx.payerShareAmount)
      : '',
  );
  const [isPrivate, setIsPrivate] = useState<boolean>(
    editingTx?.isPrivate ?? false,
  );
  const [note, setNote] = useState<string>(editingTx?.note || '');
  const [tags, setTags] = useState<string[]>(editingTx?.tags || []);
  const [images, setImages] = useState<string[]>(editingTx?.images || []);
  const [occurredDate, setOccurredDate] = useState<string>(
    editingTx?.occurredAt
      ? editingTx.occurredAt.slice(0, 10)
      : new Date().toISOString().slice(0, 10),
  );

  const [uploadingImg, setUploadingImg] = useState(false);

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const [catList, accRes] = await Promise.all([
          categoriesApi.list(),
          accountsApi.list(),
        ]);
        setCategories(catList);
        setAccounts(accRes.accounts);

        if (!editingTx) {
          const firstAcc = accRes.accounts[0];
          if (firstAcc) setAccountId(firstAcc.id);
          if (accRes.accounts[1]) setTargetAccountId(accRes.accounts[1].id);
          const firstExpenseCat = catList.find((c) => c.type === 'EXPENSE');
          if (firstExpenseCat) setCategoryId(firstExpenseCat.id);
        }
      } catch {
        // 统一拦截器已提示错误
      }
    };
    loadMeta();
  }, []);

  // 切换支出/收入时自动选中对应类型的第一个分类
  const filteredCategories = categories.filter(
    (c) => c.type === (type === 'INCOME' ? 'INCOME' : 'EXPENSE'),
  );

  const handleSwitchType = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'EXPENSE' || nextType === 'INCOME') {
      const firstMatch = categories.find((c) => c.type === nextType);
      if (firstMatch) {
        setCategoryId(firstMatch.id);
      }
    }
  };

  /**
   * 支持从相册选图或直接调用相机拍摄账单小票凭证（最多 3 张，loading 在 finally 关闭）
   */
  const handlePickImage = async (mode: 'library' | 'camera') => {
    if (images.length >= 3) {
      showToast('每笔账单最多上传 3 张凭证图片', 'info');
      return;
    }

    let picked: ImagePicker.ImagePickerResult;
    if (mode === 'camera') {
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        showToast('请授予相机权限以拍摄小票凭证', 'error');
        return;
      }
      picked = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('请允许访问相册以添加凭证图片', 'error');
        return;
      }
      picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
    }

    if (picked.canceled || !picked.assets?.[0]) {
      return;
    }

    setUploadingImg(true);
    try {
      const asset = picked.assets[0];
      const uploaded = await importExportApi.uploadImage(
        asset.uri,
        asset.fileName || `receipt_${Date.now()}.jpg`,
      );
      setImages((prev) => [...prev, uploaded.url]);
    } catch {
      // 错误已由请求层提示
    } finally {
      setUploadingImg(false);
    }
  };

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  /**
   * 完成必填项校验后直接提交后端（并发防重由公共请求层负责，失败保留页面全部输入草稿）
   */
  const handleSubmit = async (finalAmount: number) => {
    if (!finalAmount || finalAmount <= 0) {
      showToast('请输入大于 0 的账单金额', 'error');
      return;
    }
    if (!accountId) {
      showToast('请选择资金账户', 'error');
      return;
    }
    if (type !== 'TRANSFER' && !categoryId) {
      showToast('请选择收支分类', 'error');
      return;
    }
    if (type === 'TRANSFER' && (!targetAccountId || targetAccountId === accountId)) {
      showToast('请选择不同的转入目标账户', 'error');
      return;
    }

    const now = new Date();
    const timeSuffix = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const occurredAtIso = /^\d{4}-\d{2}-\d{2}$/.test(occurredDate.trim())
      ? `${occurredDate.trim()}T${timeSuffix}`
      : now.toISOString();

    const effectiveNeedAa =
      type === 'EXPENSE' && ownership === 'SHARED' && !isPrivate
        ? needAa
        : false;
    const parsedCustomShare =
      effectiveNeedAa && customShareStr.trim() !== ''
        ? Number(customShareStr.trim())
        : null;

    const payload = {
      type,
      amount: finalAmount,
      categoryId: type === 'TRANSFER' ? null : categoryId,
      accountId,
      targetAccountId: type === 'TRANSFER' ? targetAccountId : null,
      ownership: type === 'TRANSFER' ? ('PERSONAL' as const) : ownership,
      needAa: effectiveNeedAa,
      payerShareAmount:
        parsedCustomShare !== null && Number.isFinite(parsedCustomShare)
          ? parsedCustomShare
          : null,
      isPrivate,
      occurredAt: occurredAtIso,
      note,
      tags,
      images,
    };

    try {
      if (editingTx) {
        await transactionsApi.update(editingTx.id, payload);
        showToast('账单修改已保存', 'success');
      } else {
        await transactionsApi.create(payload);
        showToast('记账成功', 'success');
      }
      bumpDataVersion();
      navigation.goBack();
    } catch {
      // 保留草稿
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {/* 顶部关闭与类型切换栏 */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <Pressable onPress={() => navigation.goBack()} style={styles.closeBtn}>
          <Text style={[styles.closeText, { color: colors.textSecondary }]}>
            取消
          </Text>
        </Pressable>

        <View
          style={[styles.typeTabs, { backgroundColor: colors.surfaceMuted }]}
        >
          {(
            [
              { key: 'EXPENSE', label: '支出' },
              { key: 'INCOME', label: '收入' },
              { key: 'TRANSFER', label: '转账' },
            ] as const
          ).map((tab) => {
            const active = type === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => handleSwitchType(tab.key)}
                style={[
                  styles.typeTabItem,
                  active ? { backgroundColor: colors.primary } : null,
                ]}
              >
                <Text
                  style={[
                    styles.typeTabText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.closeBtn} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
      >
        {/* 分类图标网格（支出/收入显示） */}
        {type !== 'TRANSFER' ? (
          <View style={styles.catGrid}>
            {filteredCategories.map((cat) => {
              const selected = cat.id === categoryId;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
                  style={styles.catCell}
                >
                  <View
                    style={[
                      styles.catIconBox,
                      {
                        backgroundColor: selected
                          ? colors.primary
                          : colors.surface,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={styles.catEmoji}>{cat.icon}</Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.catName,
                      {
                        color: selected ? colors.primary : colors.textSecondary,
                        fontWeight: selected ? '700' : '500',
                      },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* 资金账户选择 */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            {type === 'TRANSFER' ? '转出资金账户' : '选择资金账户'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.chipRow}>
              {accounts.map((acc) => {
                const active = acc.id === accountId;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setAccountId(acc.id)}
                    style={[
                      styles.accChip,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surfaceMuted,
                        borderColor: active ? colors.primary : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '600',
                        color: active ? colors.primary : colors.textPrimary,
                      }}
                    >
                      {acc.icon} {acc.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {type === 'TRANSFER' ? (
            <>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.textSecondary, marginTop: 12 },
                ]}
              >
                转入目标账户
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {accounts.map((acc) => {
                    const active = acc.id === targetAccountId;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setTargetAccountId(acc.id)}
                        style={[
                          styles.accChip,
                          {
                            backgroundColor: active
                              ? colors.incomeSoft
                              : colors.surfaceMuted,
                            borderColor: active ? colors.income : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: active ? colors.income : colors.textPrimary,
                          }}
                        >
                          {acc.icon} {acc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          ) : null}
        </View>

        {/* 情侣双人归属、AA 与惊喜私密开关 */}
        {type !== 'TRANSFER' ? (
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.switchLine}>
              <Text style={[styles.switchTitle, { color: colors.textPrimary }]}>
                消费归属
              </Text>
              <View style={styles.ownershipCapsules}>
                {(
                  [
                    { key: 'PERSONAL', label: '个人账单' },
                    { key: 'SHARED', label: '💑 共同开销' },
                  ] as const
                ).map((opt) => {
                  const active = ownership === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        setOwnership(opt.key);
                        if (opt.key === 'SHARED' && user?.partner && !isPrivate) {
                          setNeedAa(true);
                        } else {
                          setNeedAa(false);
                        }
                      }}
                      style={[
                        styles.smallCapsule,
                        {
                          backgroundColor: active
                            ? colors.primary
                            : colors.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: active ? '#FFFFFF' : colors.textSecondary,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {type === 'EXPENSE' && ownership === 'SHARED' && !isPrivate ? (
              <>
                <View style={[styles.switchLine, styles.dividerTop]}>
                  <View style={styles.flex}>
                    <Text
                      style={[styles.switchTitle, { color: colors.textPrimary }]}
                    >
                      纳入 AA 垫付平账（默认 50% : 50%）
                    </Text>
                    <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                      开启后自动计入双人待平账差额，也支持下方自定义我承担金额
                    </Text>
                  </View>
                  <Switch
                    value={needAa}
                    onValueChange={setNeedAa}
                    trackColor={{ true: colors.primary }}
                  />
                </View>

                {needAa ? (
                  <View style={[styles.switchLine, { marginTop: 8 }]}>
                    <Text
                      style={{
                        fontSize: 12,
                        color: colors.textSecondary,
                        fontWeight: '600',
                      }}
                    >
                      我个人承担额（留空默认对半均摊）：
                    </Text>
                    <TextInput
                      value={customShareStr}
                      onChangeText={setCustomShareStr}
                      keyboardType="decimal-pad"
                      placeholder="默认 50%"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.dateInput,
                        {
                          width: 96,
                          height: 34,
                          backgroundColor: colors.surfaceMuted,
                          color: colors.textPrimary,
                          textAlign: 'right',
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </>
            ) : null}

            <View style={[styles.switchLine, styles.dividerTop]}>
              <View style={styles.flex}>
                <Text
                  style={[styles.switchTitle, { color: colors.textPrimary }]}
                >
                  🔒 惊喜私密账单（暂对 TA 隐藏）
                </Text>
                <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                  准备生日或纪念日礼物防剧透，后续可随时一键公开
                </Text>
              </View>
              <Switch
                value={isPrivate}
                onValueChange={(val) => {
                  setIsPrivate(val);
                  if (val) setNeedAa(false);
                }}
                trackColor={{ true: colors.warning }}
              />
            </View>
          </View>
        ) : null}

        {/* 日期、备注、快捷标签与凭证小票照片 */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.dateNoteRow}>
            <TextInput
              value={occurredDate}
              onChangeText={setOccurredDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.dateInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="写点备注（如：和对象的周末火锅）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.noteInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 10 }}
          >
            <View style={styles.chipRow}>
              {QUICK_TAGS.map((tg) => {
                const active = tags.includes(tg);
                return (
                  <Pressable
                    key={tg}
                    onPress={() => toggleTag(tg)}
                    style={[
                      styles.tagChip,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        color: active ? colors.primary : colors.textSecondary,
                        fontWeight: active ? '700' : '500',
                      }}
                    >
                      #{tg}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.photosRow}>
            {images.map((imgUrl, idx) => (
              <View key={`${imgUrl}_${idx}`} style={styles.photoWrap}>
                <Image
                  source={{ uri: resolveUploadUrl(imgUrl) }}
                  style={styles.photoThumb}
                />
                <Pressable
                  onPress={() =>
                    setImages((prev) => prev.filter((_, i) => i !== idx))
                  }
                  style={styles.photoRemove}
                >
                  <Text style={{ color: '#FFF', fontSize: 10 }}>✕</Text>
                </Pressable>
              </View>
            ))}

            {images.length < 3 ? (
              <>
                <Pressable
                  onPress={() => handlePickImage('camera')}
                  disabled={uploadingImg}
                  style={[
                    styles.addPhotoBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 17 }}>📷</Text>
                  <Text style={{ fontSize: 10, color: colors.textMuted }}>
                    {uploadingImg ? '上传中' : '拍小票'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePickImage('library')}
                  disabled={uploadingImg}
                  style={[
                    styles.addPhotoBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 17 }}>🖼️</Text>
                  <Text style={{ fontSize: 10, color: colors.textMuted }}>
                    {uploadingImg ? '上传中' : '相册选'}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {/* 底部加减运算键盘 */}
      <CalculatorPad
        expression={expression}
        onChangeExpression={setExpression}
        onSubmit={handleSubmit}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 48,
  },
  closeText: {
    fontSize: 15,
    fontWeight: '600',
  },
  typeTabs: {
    flexDirection: 'row',
    borderRadius: 11,
    padding: 3,
    width: 210,
  },
  typeTabItem: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  typeTabText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scrollBody: {
    padding: 14,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  catCell: {
    width: '25%',
    alignItems: 'center',
    marginBottom: 12,
  },
  catIconBox: {
    width: 46,
    height: 46,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  catEmoji: {
    fontSize: 22,
  },
  catName: {
    fontSize: 12,
  },
  sectionCard: {
    borderRadius: 15,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  accChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dividerTop: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.2)',
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  switchDesc: {
    fontSize: 11,
    marginTop: 2,
  },
  ownershipCapsules: {
    flexDirection: 'row',
    gap: 6,
  },
  smallCapsule: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  dateNoteRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dateInput: {
    width: 106,
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 12,
    fontWeight: '600',
  },
  noteInput: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  photosRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  photoWrap: {
    position: 'relative',
  },
  photoThumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
  },
  photoRemove: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhotoBtn: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
