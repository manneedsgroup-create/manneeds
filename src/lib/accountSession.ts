import { firebaseAuth } from './firebase';
import { createFirebaseDataClient, supabase } from './supabase';

export async function getAccountSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) return { client: supabase, session, firebaseUser: null, token: session.access_token };

  const firebaseUser = firebaseAuth.currentUser;
  if (!firebaseUser) return null;

  const token = await firebaseUser.getIdToken();
  return { client: createFirebaseDataClient(async () => token), session: null, firebaseUser, token };
}
