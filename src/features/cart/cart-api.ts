import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useCallback } from 'react';
import { Alert } from 'react-native';

import { showToast } from '@/components/feedback/Toast';
import {
  commerceApi,
  errorMessage,
  type CommerceCart,
  type MarketplaceMenuItem,
} from '@/core/api';
import { signInHref } from '@/features/authentication/sign-in-return';
import { useAuthStore } from '@/store/auth-store';

/**
 * The buyer's draft carts on the server (`/api/cart/all`): one per stall they added dishes at,
 * like Grab. Adding at another stall starts a new draft and leaves the others alone; coming back
 * to a stall finds its cart waiting. Guests are asked to sign in before anything is added.
 */
export const CARTS_KEY = ['commerce', 'carts'] as const;

export function useCarts() {
  const isCustomer = useAuthStore((s) => s.user?.role_code === 'CUSTOMER');
  return useQuery({
    queryKey: CARTS_KEY,
    queryFn: () => commerceApi.carts(),
    enabled: isCustomer,
  });
}

/** The draft cart held at one stall, or null when there is none. */
export function useStoreCart(storefrontId: number | null | undefined) {
  const carts = useCarts();
  return storefrontId == null ? null : (carts.data?.find((c) => c.storefrontId === storefrontId) ?? null);
}

export const cartCount = (cart: CommerceCart | null | undefined) =>
  cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;

/** Dishes across every draft cart (the number on the cart button). */
export const cartsCount = (carts: CommerceCart[] | null | undefined) =>
  carts?.reduce((n, c) => n + cartCount(c), 0) ?? 0;

/** The list after a mutation returned a stall's cart (null or empty: that cart is gone). */
export function putCart(
  carts: CommerceCart[],
  storefrontId: number,
  next: CommerceCart | null | undefined,
): CommerceCart[] {
  if (!next || next.items.length === 0) return carts.filter((c) => c.storefrontId !== storefrontId);
  return carts.some((c) => c.storefrontId === storefrontId)
    ? carts.map((c) => (c.storefrontId === storefrontId ? next : c))
    : [next, ...carts];
}

/**
 * Sends a guest to sign in, explaining why (the web's "Đăng nhập để đặt món"). With `comeBack`, a
 * buyer returns to this screen afterwards, with what they had typed (the complaint form).
 */
export function askToSignIn(reason = 'Đăng nhập để thêm món vào giỏ và đặt trước.', comeBack = false) {
  Alert.alert('Cần đăng nhập', reason, [
    { text: 'Để sau', style: 'cancel' },
    { text: 'Đăng nhập', onPress: () => router.push(signInHref(comeBack) as Href) },
  ]);
}

export function useAddToCart() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const add = useMutation({
    mutationFn: (item: MarketplaceMenuItem) => commerceApi.addCartItem(item.menuItemId, 1),
    onSuccess: (cart) => {
      queryClient.setQueryData<CommerceCart[]>(CARTS_KEY, (old) => putCart(old ?? [], cart.storefrontId, cart));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    onError: (err) => showToast(errorMessage(err), 'error'),
  });

  return useCallback(
    (item: MarketplaceMenuItem) => {
      if (!user) {
        askToSignIn();
        return;
      }
      add.mutate(item);
    },
    [user, add],
  );
}

/**
 * − n + on a cart line; 0 removes it. Results replace that stall's cart in the cache. The server
 * overwrites the line's note on every update, so the note the buyer typed is sent back with the
 * new quantity (as the web's cart does); otherwise each tap would erase it.
 */
export function useSetCartQuantity() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ storefrontId, menuItemId, quantity }: { storefrontId: number; menuItemId: number; quantity: number }) => {
      if (quantity <= 0) return commerceApi.removeCartItem(menuItemId);
      const note =
        queryClient
          .getQueryData<CommerceCart[]>(CARTS_KEY)
          ?.find((c) => c.storefrontId === storefrontId)
          ?.items.find((i) => i.menuItemId === menuItemId)?.note ?? null;
      return commerceApi.updateCartItem(menuItemId, Math.min(99, quantity), note);
    },
    onSuccess: (cart, { storefrontId }) =>
      queryClient.setQueryData<CommerceCart[]>(CARTS_KEY, (old) => putCart(old ?? [], storefrontId, cart)),
    onError: (err) => showToast(errorMessage(err), 'error'),
  });
}

/** Drops one stall's cart; the other stalls' drafts stay. */
export function useClearCart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (storefrontId: number) => commerceApi.clearCart(storefrontId),
    onSuccess: (_, storefrontId) =>
      queryClient.setQueryData<CommerceCart[]>(CARTS_KEY, (old) => putCart(old ?? [], storefrontId, null)),
    onError: (err) => showToast(errorMessage(err), 'error'),
  });
}
