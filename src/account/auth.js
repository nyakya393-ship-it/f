import {getSupabaseClient} from '../cloud/supabase-client.js';

const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validateEmail(email){const value=String(email||'').trim();if(!emailPattern.test(value))throw new Error('メールアドレスを正しく入力してください');return value;}
function validatePassword(password){if(typeof password!=='string'||password.length<8)throw new Error('パスワードは8文字以上にしてください');return password;}
function redirectUrl(){return new URL('./',window.location.href).href;}

export async function signUpWithEmail(email,password){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.signUp({email:validateEmail(email),password:validatePassword(password),options:{emailRedirectTo:redirectUrl()}});
 if(error)throw error;
 return {user:data.user,session:data.session,confirmationRequired:!data.session};
}
export async function signInWithEmail(email,password){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.signInWithPassword({email:validateEmail(email),password:String(password||'')});
 if(error)throw error;
 return data;
}
export async function signInWithGoogle(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirectUrl(),queryParams:{prompt:'select_account'}}});
 if(error)throw error;
 return data;
}
export async function requestPasswordReset(email){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.resetPasswordForEmail(validateEmail(email),{redirectTo:redirectUrl()});
 if(error)throw error;
 return data;
}
export async function updatePassword(password){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.updateUser({password:validatePassword(password)});
 if(error)throw error;
 return data;
}
export async function getSession(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.getSession();
 if(error)throw error;
 return data.session;
}
export async function getCurrentUser(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.getUser();
 if(error)throw error;
 return data.user;
}
export async function onAuthStateChange(callback){
 const client=await getSupabaseClient();
 const {data}=client.auth.onAuthStateChange(callback);
 return ()=>data.subscription.unsubscribe();
}
export async function signOut(scope='local'){
 const client=await getSupabaseClient();
 const {error}=await client.auth.signOut({scope});
 if(error)throw error;
}
export async function linkGoogleIdentity(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.linkIdentity({provider:'google',options:{redirectTo:redirectUrl()}});
 if(error)throw error;
 return data;
}
export async function unlinkIdentity(identity){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.unlinkIdentity(identity);
 if(error)throw error;
 return data;
}
export async function listMfaFactors(){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.mfa.listFactors();
 if(error)throw error;
 return data;
}
export async function enrollTotp(friendlyName='Horagai Bay Viewer'){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName});
 if(error)throw error;
 return data;
}
export async function challengeMfa(factorId){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.mfa.challenge({factorId});
 if(error)throw error;
 return data;
}
export async function verifyMfa(factorId,challengeId,code){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.mfa.verify({factorId,challengeId,code:String(code||'').trim()});
 if(error)throw error;
 return data;
}
export async function unenrollMfa(factorId){
 const client=await getSupabaseClient();
 const {data,error}=await client.auth.mfa.unenroll({factorId});
 if(error)throw error;
 return data;
}
