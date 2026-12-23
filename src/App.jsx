import React, { useState, useEffect, useMemo } from "react";
import {
  Sparkles,
  ShoppingBag,
  Package,
  Users,
  TrendingUp,
  DollarSign,
  Search,
  Plus,
  Minus,
  Trash2,
  Edit3,
  Check,
  X,
  LogOut,
  AlertTriangle,
  Calendar,
  CreditCard,
  Banknote,
  QrCode,
  UserPlus,
  Store,
  ClipboardList,
  Award,
  Clock,
  Eye,
  EyeOff,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Receipt,
  Layers,
} from "lucide-react";
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  runTransaction,
} from "firebase/firestore";
import { auth, db } from "./firebase";

const CATEGORIES = [
  "Batom & Gloss",
  "Base & Corretivo",
  "Olhos & Sobrancelhas",
  "Blush, Iluminador & Pó",
  "Skincare",
  "Acessórios & Pincéis",
];

const PAYMENT_METHODS = [
  { id: "Pix", label: "Pix", icon: QrCode },
  { id: "Crédito", label: "Crédito", icon: CreditCard },
  { id: "Débito", label: "Débito", icon: CreditCard },
  { id: "Dinheiro", label: "Dinheiro", icon: Banknote },
];

const ORDER_STATUS_OPTIONS = [
  {
    id: "pago",
    label: "Pago",
    selectClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    badgeClass: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "não pago",
    label: "Não pago",
    selectClass: "bg-amber-50 text-amber-700 border-amber-200",
    badgeClass: "bg-amber-100 text-amber-700",
  },
  {
    id: "entregue",
    label: "Entregue",
    selectClass: "bg-sky-50 text-sky-700 border-sky-200",
    badgeClass: "bg-sky-100 text-sky-700",
  },
];

const normalizeOrderStatus = (status) => {
  if (!status) return "pago";
  const cleaned = String(status).trim().toLowerCase();
  if (!cleaned || cleaned === "concluido") return "pago";
  if (cleaned === "reembolsado") return "cancelado";
  return cleaned;
};

const formatCurrency = (value) => {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value) || 0);
};

const parseDate = (timestamp) => {
  if (!timestamp) return new Date();
  if (typeof timestamp.toDate === "function") return timestamp.toDate();
  if (timestamp.seconds) return new Date(timestamp.seconds * 1000);
  return new Date(timestamp);
};

const formatDateTime = (timestamp) => {
  const date = parseDate(timestamp);
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getCurrentMonthKey = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

const isExpiringSoon = (expiryDateStr) => {
  if (!expiryDateStr) return false;
  const expiry = new Date(`${expiryDateStr}T23:59:59`);
  const now = new Date();
  const diffDays = (expiry - now) / (1000 * 60 * 60 * 24);
  return diffDays <= 30;
};

// Verifica exclusivamente se o produto possui estoque zerado ou baixo estoque (<= 3 un.)
const getProductStockStatus = (product) => {
  const variations = Array.isArray(product?.variations) ? product.variations : [];
  const totalStock = variations.reduce(
    (acc, v) => acc + Number(v.stock || 0),
    0,
  );
  const isZeroStock =
    totalStock === 0 || variations.some((v) => Number(v.stock || 0) === 0);
  const isLowStock = variations.some(
    (v) => Number(v.stock || 0) > 0 && Number(v.stock || 0) <= 3,
  );

  return {
    totalStock,
    isZeroStock,
    isLowStock,
    hasStockAlert: isZeroStock || isLowStock,
  };
};

export default function App() {
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [firebaseError, setFirebaseError] = useState("");

  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem("lumi_beauty_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Inicializa sessão técnica do Firebase Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseReady(true);
        setFirebaseError("");
      } else {
        try {
          await signInAnonymously(auth);
        } catch (err) {
          console.error("Erro na autenticação Firebase:", err);
          setFirebaseError(
            'Não foi possível conectar ao Firebase. Verifique o .env.local e ative o login "Anônimo" em Authentication > Sign-in method no Console do Firebase.',
          );
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // Listeners em tempo real no Firestore (coleções raiz: users, products, orders)
  useEffect(() => {
    if (!firebaseReady) return;

    const unsubUsers = onSnapshot(
      collection(db, "users"),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setUsers(list);
      },
      (err) => {
        console.error("Erro ao ler usuários:", err);
        setFirebaseError(
          "Erro de permissão ao ler usuários. Verifique as regras do Firestore.",
        );
      },
    );

    const unsubProducts = onSnapshot(
      collection(db, "products"),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setProducts(list);
      },
      (err) => {
        console.error("Erro ao ler produtos:", err);
        setFirebaseError(
          "Erro de permissão ao ler produtos. Verifique se as regras do Firestore expiraram.",
        );
      },
    );

    const unsubOrders = onSnapshot(
      collection(db, "orders"),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => parseDate(b.createdAt) - parseDate(a.createdAt));
        setOrders(list);
      },
      (err) => console.error("Erro ao ler pedidos:", err),
    );

    return () => {
      unsubUsers();
      unsubProducts();
      unsubOrders();
    };
  }, [firebaseReady]);

  // Sincroniza usuário logado com atualizações do banco (desloga se desativado ou removido)
  useEffect(() => {
    if (!currentUser || users.length === 0) return;
    const freshUser = users.find((u) => u.id === currentUser.id);
    if (!freshUser || freshUser.active === false) {
      handleLogout();
    } else {
      setCurrentUser(freshUser);
      sessionStorage.setItem("lumi_beauty_user", JSON.stringify(freshUser));
    }
  }, [users]);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    sessionStorage.setItem("lumi_beauty_user", JSON.stringify(user));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    sessionStorage.removeItem("lumi_beauty_user");
  };

  if (firebaseError) {
    return (
      <div className="min-h-screen bg-rose-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-rose-200 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Configuração do Firebase Pendente
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {firebaseError}
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseReady) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-pink-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center animate-pulse shadow-lg shadow-rose-200">
            <Sparkles className="w-6 h-6" />
          </div>
          <p className="text-sm font-medium text-slate-600">
            Conectando à Lumi Beauty...
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen users={users} onLogin={handleLoginSuccess} />;
  }

  return currentUser.role === "dona" ? (
    <OwnerPortal
      currentUser={currentUser}
      users={users}
      products={products}
      orders={orders}
      onLogout={handleLogout}
    />
  ) : (
    <SalespersonPortal
      currentUser={currentUser}
      products={products}
      orders={orders}
      onLogout={handleLogout}
    />
  );
}

/* ============================================================================
   TELA DE LOGIN E CADASTRO INDIVIDUAL
   ============================================================================ */
function AuthScreen({ users, onLogin }) {
  const hasOwner = useMemo(() => users.some((u) => u.role === "dona"), [users]);
  const [mode, setMode] = useState("login"); // 'login' | 'register-seller' | 'setup-owner'

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const resetForm = (nextMode) => {
    setMode(nextMode);
    setError("");
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();

      if (mode === "login") {
        const found = users.find(
          (u) =>
            u.email?.toLowerCase() === normalizedEmail &&
            u.password === password,
        );
        if (!found) {
          setError("E-mail ou senha incorretos.");
          setLoading(false);
          return;
        }
        if (found.active === false) {
          setError("Este acesso foi desativado pela proprietária.");
          setLoading(false);
          return;
        }
        onLogin(found);
      } else if (mode === "register-seller") {
        if (!name.trim() || !normalizedEmail || password.length < 4) {
          setError(
            "Preencha nome, e-mail e uma senha de pelo menos 4 caracteres.",
          );
          setLoading(false);
          return;
        }
        const alreadyExists = users.some(
          (u) => u.email?.toLowerCase() === normalizedEmail,
        );
        if (alreadyExists) {
          setError("Já existe uma conta cadastrada com este e-mail.");
          setLoading(false);
          return;
        }

        const newSeller = {
          name: name.trim(),
          email: normalizedEmail,
          phone: phone.trim(),
          password,
          role: "vendedora",
          active: true,
          createdAt: serverTimestamp(),
        };

        const docRef = await addDoc(collection(db, "users"), newSeller);
        onLogin({ id: docRef.id, ...newSeller });
      } else if (mode === "setup-owner") {
        if (hasOwner) {
          setError("A conta da proprietária já foi configurada.");
          setLoading(false);
          return;
        }
        if (!name.trim() || !normalizedEmail || password.length < 4) {
          setError("Preencha todos os campos (senha mínima de 4 caracteres).");
          setLoading(false);
          return;
        }

        const newOwner = {
          name: name.trim(),
          email: normalizedEmail,
          phone: phone.trim(),
          password,
          role: "dona",
          active: true,
          createdAt: serverTimestamp(),
        };

        const docRef = await addDoc(collection(db, "users"), newOwner);
        onLogin({ id: docRef.id, ...newOwner });
      }
    } catch (err) {
      console.error(err);
      setError("Ocorreu um erro ao processar sua solicitação.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-pink-100/60 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        {/* Marca */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-600 to-pink-500 text-white shadow-lg shadow-rose-200 mb-3">
            <Sparkles className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Lumi Beauty
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestão de Estoque, Equipe & PDV
          </p>
        </div>

        {/* Card Principal */}
        <div className="bg-white rounded-3xl shadow-xl shadow-rose-100/60 border border-rose-100 overflow-hidden">
          {/* Abas de Acesso */}
          <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/70 p-1.5 gap-1">
            <button
              type="button"
              onClick={() => resetForm("login")}
              className={`py-2.5 text-sm font-semibold rounded-xl transition ${
                mode === "login"
                  ? "bg-white text-rose-600 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Entrar no Sistema
            </button>
            <button
              type="button"
              onClick={() => resetForm("register-seller")}
              className={`py-2.5 text-sm font-semibold rounded-xl transition ${
                mode === "register-seller"
                  ? "bg-white text-rose-600 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Cadastro Vendedora
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {mode === "login" && "Bem-vinda de volta"}
                {mode === "register-seller" && "Criar Conta de Vendedora"}
                {mode === "setup-owner" && "Configurar Conta da Proprietária"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {mode === "login" &&
                  "Acesse com seu e-mail e senha individuais."}
                {mode === "register-seller" &&
                  "Cada vendedora possui login próprio para registrar suas vendas."}
                {mode === "setup-owner" &&
                  "Crie o acesso administrativo principal da loja Lumi Beauty."}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode !== "login" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Mariana Silva"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                E-mail *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seuemail@lumibeauty.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            {mode === "register-seller" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp / Telefone (Opcional)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Senha *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm shadow-md shadow-rose-200 transition disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? "Processando..."
                : mode === "login"
                  ? "Entrar"
                  : mode === "register-seller"
                    ? "Concluir Cadastro"
                    : "Criar Conta da Dona"}
            </button>

            {!hasOwner && mode !== "setup-owner" && (
              <div className="pt-3 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => resetForm("setup-owner")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Primeiro acesso? Configurar conta da Dona da Loja
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   PAINEL DA DONA (PROPRIETÁRIA)
   ============================================================================ */
function OwnerPortal({ currentUser, users, products, orders, onLogout }) {
  const [activeTab, setActiveTab] = useState("dashboard"); // 'dashboard' | 'products' | 'orders' | 'team'
  const [productInitialFilter, setProductInitialFilter] = useState("all");
  const [period, setPeriod] = useState("month"); // 'today' | 'week' | 'month' | 'all'
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());

  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);

  const salespersons = useMemo(
    () => users.filter((u) => u.role === "vendedora"),
    [users],
  );

  // Quantidade de pedidos ativos no quadro (exclui "entregue" e "cancelado"/"reembolsado")
  const activeBoardOrdersCount = useMemo(
    () =>
      orders.filter((o) => {
        const status = normalizeOrderStatus(o.status);
        return status !== "entregue" && status !== "cancelado";
      }).length,
    [orders],
  );

  // Filtra pedidos concluídos pelo período selecionado no Dashboard
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 7);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return orders.filter((order) => {
      if (normalizeOrderStatus(order.status) === "cancelado") return false;
      const d = parseDate(order.createdAt);
      if (period === "today") return d >= startOfToday;
      if (period === "week") return d >= startOfWeek;
      if (period === "month") return d >= startOfMonth;
      return true;
    });
  }, [orders, period]);

  // Métricas principais
  const metrics = useMemo(() => {
    let revenue = 0;
    let profit = 0;

    filteredOrders.forEach((o) => {
      revenue += Number(o.totalAmount) || 0;
      profit += Number(o.totalProfit) || 0;
    });

    const salesCount = filteredOrders.length;
    const avgTicket = salesCount > 0 ? revenue / salesCount : 0;

    const paymentBreakdown = PAYMENT_METHODS.map((pm) => {
      const sum = filteredOrders
        .filter((o) => o.paymentMethod === pm.id)
        .reduce((acc, o) => acc + (Number(o.totalAmount) || 0), 0);
      return { ...pm, total: sum };
    });

    return { revenue, profit, salesCount, avgTicket, paymentBreakdown };
  }, [filteredOrders]);

  // Tabela mensal de clientes atendidos por vendedora
  const monthlyPerformance = useMemo(() => {
    const monthOrders = orders.filter((o) => {
      if (normalizeOrderStatus(o.status) === "cancelado") return false;
      const d = parseDate(o.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return key === selectedMonth;
    });

    const rows = salespersons.map((seller) => {
      const sellerOrders = monthOrders.filter((o) => o.sellerId === seller.id);
      const clientsCount = sellerOrders.length;
      const totalSold = sellerOrders.reduce(
        (acc, o) => acc + (Number(o.totalAmount) || 0),
        0,
      );
      const itemsCount = sellerOrders.reduce(
        (acc, o) =>
          acc +
          (o.items || []).reduce(
            (sum, item) => sum + (Number(item.quantity) || 0),
            0,
          ),
        0,
      );

      return {
        id: seller.id,
        name: seller.name,
        active: seller.active !== false,
        clientsCount,
        itemsCount,
        totalSold,
        avgTicket: clientsCount > 0 ? totalSold / clientsCount : 0,
      };
    });

    // Inclui vendas feitas diretamente pela Dona, se houver
    const ownerOrders = monthOrders.filter((o) => o.sellerRole === "dona");
    if (ownerOrders.length > 0) {
      const totalSold = ownerOrders.reduce(
        (acc, o) => acc + (Number(o.totalAmount) || 0),
        0,
      );
      const itemsCount = ownerOrders.reduce(
        (acc, o) =>
          acc +
          (o.items || []).reduce(
            (sum, item) => sum + (Number(item.quantity) || 0),
            0,
          ),
        0,
      );
      rows.push({
        id: "owner-direct",
        name: `${currentUser.name} (Proprietária)`,
        active: true,
        clientsCount: ownerOrders.length,
        itemsCount,
        totalSold,
        avgTicket: totalSold / ownerOrders.length,
      });
    }

    return rows.sort(
      (a, b) => b.clientsCount - a.clientsCount || b.totalSold - a.totalSold,
    );
  }, [orders, salespersons, selectedMonth, currentUser]);

  // Total geral de produtos cadastrados (independente de baixo estoque ou zerado)
  const totalRegisteredProductsCount = products.length;

  // Contagem EXCLUSIVA de alertas de estoque (apenas itens zerados ou com baixo estoque)
  const stockAlertsCount = useMemo(() => {
    return products.filter((p) => getProductStockStatus(p).hasStockAlert).length;
  }, [products]);

  const handleOpenNewProduct = () => {
    setEditingProduct(null);
    setIsProductModalOpen(true);
  };

  const handleOpenEditProduct = (product) => {
    setEditingProduct(product);
    setIsProductModalOpen(true);
  };

  const handleOpenNewOrder = () => {
    setEditingOrder(null);
    setIsOrderModalOpen(true);
  };

  const handleOpenEditOrder = (order) => {
    setEditingOrder(order);
    setIsOrderModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-pink-500 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg tracking-tight text-slate-900">
                  Lumi Beauty
                </span>
                <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded-full bg-rose-100 text-rose-700">
                  Dona
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">
                Olá, {currentUser.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={handleOpenNewOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar Pedido</span>
            </button>
            <button
              onClick={onLogout}
              title="Sair"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs sm:text-sm font-medium transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Navegação */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto">
          {[
            { id: "dashboard", label: "Dashboard & Equipe", icon: TrendingUp },
            {
              id: "products",
              label: "Produtos & Estoque",
              icon: Package,
              badge: totalRegisteredProductsCount,
            },
            {
              id: "orders",
              label: "Pedidos",
              icon: ClipboardList,
              badge: activeBoardOrdersCount,
            },
            {
              id: "team",
              label: "Funcionárias",
              icon: Users,
              badge: salespersons.length,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (tab.id === "products") {
                    setProductInitialFilter("all");
                  }
                  setActiveTab(tab.id);
                }}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "border-rose-600 text-rose-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge !== null && tab.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full ${
                      active
                        ? "bg-rose-100 text-rose-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Conteúdo */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === "dashboard" && (
          <>
            {/* Filtro de Período */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Resumo Financeiro & Vendas
                </h2>
                <p className="text-xs text-slate-500">
                  Acompanhe o rendimento em dinheiro e o volume de vendas por
                  período.
                </p>
              </div>
              <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs self-start">
                {[
                  { id: "today", label: "Hoje" },
                  { id: "week", label: "Semana" },
                  { id: "month", label: "Mês" },
                  { id: "all", label: "Tudo" },
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPeriod(p.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      period === p.id
                        ? "bg-rose-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cards de Indicadores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase">
                    Rendimento (Faturamento)
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <DollarSign className="w-5 h-5" />
                  </div>
                </div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {formatCurrency(metrics.revenue)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Ticket médio: {formatCurrency(metrics.avgTicket)}
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase">
                    Lucro Líquido Estimado
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                </div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {formatCurrency(metrics.profit)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Venda menos custo cadastrado e descontos
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase">
                    Quantidade de Vendas
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                </div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {metrics.salesCount}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Pedidos concluídos no período
                </p>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-500 uppercase">
                    Alertas de Estoque
                  </span>
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                </div>
                <p className="text-2xl font-extrabold text-slate-900">
                  {stockAlertsCount}
                </p>
                <button
                  onClick={() => {
                    setProductInitialFilter("alerts");
                    setActiveTab("products");
                  }}
                  className="text-xs font-semibold text-rose-600 hover:underline mt-1 cursor-pointer"
                >
                  Ver zerados / baixo estoque →
                </button>
              </div>
            </div>

            {/* Rendimento por Forma de Pagamento */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <h3 className="text-sm font-bold text-slate-800 mb-4">
                Entradas por Forma de Pagamento
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {metrics.paymentBreakdown.map((pm) => {
                  const Icon = pm.icon;
                  return (
                    <div
                      key={pm.id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center gap-3"
                    >
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">{pm.label}</p>
                        <p className="text-sm font-bold text-slate-900">
                          {formatCurrency(pm.total)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Tabela de Clientes Atendidos por Vendedora no Mês */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Award className="w-5 h-5 text-rose-600" />
                    Atendimentos por Vendedora no Mês
                  </h3>
                  <p className="text-xs text-slate-500">
                    Quantidade de clientes atendidos e faturamento individual ao
                    longo do mês.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600">
                    Mês:
                  </label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {monthlyPerformance.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm text-slate-500 mb-3">
                    Nenhuma vendedora cadastrada ainda.
                  </p>
                  <button
                    onClick={() => setActiveTab("team")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 transition cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    Cadastrar Primeira Vendedora
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                        <th className="py-3 px-5">Vendedora</th>
                        <th className="py-3 px-4 text-center">
                          Clientes Atendidos
                        </th>
                        <th className="py-3 px-4 text-center">
                          Produtos Vendidos
                        </th>
                        <th className="py-3 px-4 text-right">Total Vendido</th>
                        <th className="py-3 px-5 text-right">Ticket Médio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {monthlyPerformance.map((row, idx) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-5 font-semibold text-slate-900 flex items-center gap-2.5">
                            <span
                              className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                                idx === 0 && row.clientsCount > 0
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span>{row.name}</span>
                            {!row.active && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                                Inativa
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700">
                              {row.clientsCount}{" "}
                              {row.clientsCount === 1 ? "cliente" : "clientes"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center text-slate-600">
                            {row.itemsCount} un.
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                            {formatCurrency(row.totalSold)}
                          </td>
                          <td className="py-3.5 px-5 text-right text-slate-600">
                            {formatCurrency(row.avgTicket)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === "products" && (
          <OwnerProductsTab
            products={products}
            initialFilter={productInitialFilter}
            onNewProduct={handleOpenNewProduct}
            onEditProduct={handleOpenEditProduct}
          />
        )}

        {activeTab === "orders" && (
          <OwnerOrdersTab
            orders={orders}
            onOpenNewOrder={handleOpenNewOrder}
            onEditOrder={handleOpenEditOrder}
          />
        )}

        {activeTab === "team" && (
          <OwnerTeamTab currentUser={currentUser} salespersons={salespersons} />
        )}
      </main>

      {/* Modal de Produto */}
      {isProductModalOpen && (
        <ProductFormModal
          product={editingProduct}
          onClose={() => setIsProductModalOpen(false)}
        />
      )}

      {/* Modal de Novo / Edição de Pedido */}
      {isOrderModalOpen && (
        <NewOrderModal
          currentUser={currentUser}
          salespersons={salespersons}
          products={products}
          editingOrder={editingOrder}
          onClose={() => {
            setIsOrderModalOpen(false);
            setEditingOrder(null);
          }}
        />
      )}
    </div>
  );
}

/* ============================================================================
   ABA DE PRODUTOS E ESTOQUE (DONA)
   ============================================================================ */
function OwnerProductsTab({
  products,
  initialFilter = "all",
  onNewProduct,
  onEditProduct,
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState(initialFilter); // 'all' | 'alerts' | 'low' | 'out' | 'expiring'

  useEffect(() => {
    setFilterType(initialFilter || "all");
  }, [initialFilter]);

  // Contagens separadas:
  // 1) Total de produtos cadastrados (TODOS os itens, independente de baixo estoque ou zerado)
  // 2) Alertas de estoque (APENAS zerados ou baixo estoque)
  const productCounts = useMemo(() => {
    let lowCount = 0;
    let outCount = 0;
    let alertsCount = 0;
    let expiringCount = 0;

    products.forEach((p) => {
      const { isZeroStock, isLowStock, hasStockAlert } =
        getProductStockStatus(p);
      if (isLowStock) lowCount += 1;
      if (isZeroStock) outCount += 1;
      if (hasStockAlert) alertsCount += 1;
      if (isExpiringSoon(p.expiryDate)) expiringCount += 1;
    });

    return {
      total: products.length,
      low: lowCount,
      out: outCount,
      alerts: alertsCount,
      expiring: expiringCount,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.brand?.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        (p.variations || []).some((v) => v.name?.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      const { isZeroStock, isLowStock, hasStockAlert } =
        getProductStockStatus(p);

      if (filterType === "alerts") return hasStockAlert;
      if (filterType === "low") return isLowStock;
      if (filterType === "out") return isZeroStock;
      if (filterType === "expiring") return isExpiringSoon(p.expiryDate);
      return true;
    });
  }, [products, searchTerm, filterType]);

  const handleQuickStockAdjust = async (product, variationId, delta) => {
    const updatedVariations = (product.variations || []).map((v) => {
      if (v.id === variationId) {
        const nextStock = Math.max(0, Number(v.stock || 0) + delta);
        return { ...v, stock: nextStock };
      }
      return v;
    });

    await updateDoc(doc(db, "products", product.id), {
      variations: updatedVariations,
      updatedAt: serverTimestamp(),
    });
  };

  const handleDeleteProduct = async (product) => {
    if (
      !window.confirm(`Deseja realmente excluir "${product.name}" do catálogo?`)
    )
      return;
    await deleteDoc(doc(db, "products", product.id));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">
              Catálogo & Controle de Estoque
            </h2>
            <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-rose-100 text-rose-700">
              {productCounts.total}{" "}
              {productCounts.total === 1
                ? "produto cadastrado"
                : "produtos cadastrados"}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {filterType !== "all" || searchTerm.trim()
              ? `Exibindo ${filteredProducts.length} de ${productCounts.total} produtos cadastrados.`
              : "Contabiliza todos os produtos cadastrados (incluindo itens zerados e com baixo estoque)."}
          </p>
        </div>
        <button
          onClick={onNewProduct}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Produto</span>
        </button>
      </div>

      {/* Busca e Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por produto, marca, categoria ou tom..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all", label: `Todos (${productCounts.total})` },
            {
              id: "alerts",
              label: `Alertas de Estoque (${productCounts.alerts})`,
            },
            { id: "low", label: `Estoque Baixo (${productCounts.low})` },
            { id: "out", label: `Zerados (${productCounts.out})` },
            {
              id: "expiring",
              label: `Próx. Validade (${productCounts.expiring})`,
            },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                filterType === f.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Produtos */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">
            Nenhum produto encontrado
          </h3>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Cadastre as maquiagens da Lumi Beauty para liberar as vendas no
            balcão.
          </p>
          <button
            onClick={onNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Cadastrar Primeiro Produto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((product) => {
            const totalStock = (product.variations || []).reduce(
              (acc, v) => acc + Number(v.stock || 0),
              0,
            );
            const profitUnit =
              Number(product.salePrice || 0) - Number(product.costPrice || 0);
            const expiring = isExpiringSoon(product.expiryDate);

            return (
              <div
                key={product.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="p-4 flex gap-3.5 border-b border-slate-100">
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                        <Sparkles className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 truncate">
                          {product.brand || "Lumi Beauty"}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                          {product.category}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-sm mt-0.5 truncate">
                        {product.name}
                      </h3>
                      <div className="flex items-baseline gap-2 mt-1.5">
                        <span className="text-base font-extrabold text-slate-900">
                          {formatCurrency(product.salePrice)}
                        </span>
                        <span className="text-[11px] text-emerald-600 font-semibold">
                          Lucro: {formatCurrency(profitUnit)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Alertas */}
                  {(expiring || totalStock === 0) && (
                    <div className="px-4 py-2 bg-amber-50/80 border-b border-amber-100 flex flex-wrap gap-2 text-[11px] font-semibold text-amber-800">
                      {totalStock === 0 && (
                        <span className="text-red-700">● Produto esgotado</span>
                      )}
                      {expiring && (
                        <span>● Validade próxima ({product.expiryDate})</span>
                      )}
                    </div>
                  )}

                  {/* Estoque por Tom/Variação */}
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-semibold">Tons / Variações</span>
                      <span>Total: {totalStock} un.</span>
                    </div>
                    {(product.variations || []).map((v) => {
                      const stock = Number(v.stock || 0);
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-slate-50 border border-slate-100"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-medium text-slate-800 truncate">
                              {v.name}
                            </span>
                            {stock <= 3 && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  stock === 0
                                    ? "bg-red-100 text-red-700"
                                    : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {stock === 0 ? "Zerado" : "Baixo"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickStockAdjust(product, v.id, -1)
                              }
                              className="w-6 h-6 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center text-xs font-bold text-slate-900">
                              {stock}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickStockAdjust(product, v.id, 1)
                              }
                              className="w-6 h-6 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Ações do Produto */}
                <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onEditProduct(product)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-rose-600 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar Produto
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProduct(product)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   MODAL DE CADASTRO / EDIÇÃO DE PRODUTO
   ============================================================================ */
function ProductFormModal({ product, onClose }) {
  const [name, setName] = useState(product?.name || "");
  const [brand, setBrand] = useState(product?.brand || "");
  const [category, setCategory] = useState(product?.category || CATEGORIES[0]);
  const [costPrice, setCostPrice] = useState(product?.costPrice ?? "");
  const [salePrice, setSalePrice] = useState(product?.salePrice ?? "");
  const [expiryDate, setExpiryDate] = useState(product?.expiryDate || "");
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || "");
  const [variations, setVariations] = useState(
    product?.variations?.length
      ? product.variations
      : [{ id: `var_${Date.now()}`, name: "Padrão / Único", stock: 10 }],
  );
  const [saving, setSaving] = useState(false);

  const handleAddVariation = () => {
    setVariations([
      ...variations,
      {
        id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: "",
        stock: 5,
      },
    ]);
  };

  const handleRemoveVariation = (id) => {
    if (variations.length <= 1) return;
    setVariations(variations.filter((v) => v.id !== id));
  };

  const handleVariationChange = (id, field, value) => {
    setVariations(
      variations.map((v) =>
        v.id === id
          ? {
              ...v,
              [field]: field === "stock" ? Math.max(0, Number(value)) : value,
            }
          : v,
      ),
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name.trim() || Number(salePrice) <= 0) return;

    const cleanVariations = variations
      .filter((v) => v.name.trim())
      .map((v) => ({
        id: v.id,
        name: v.name.trim(),
        stock: Number(v.stock) || 0,
      }));

    if (cleanVariations.length === 0) return;

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        brand: brand.trim() || "Lumi Beauty",
        category,
        costPrice: Number(costPrice) || 0,
        salePrice: Number(salePrice) || 0,
        expiryDate: expiryDate || "",
        imageUrl: imageUrl.trim(),
        variations: cleanVariations,
        updatedAt: serverTimestamp(),
      };

      if (product?.id) {
        await updateDoc(doc(db, "products", product.id), payload);
      } else {
        await addDoc(collection(db, "products"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      onClose();
    } catch (err) {
      console.error("Erro ao salvar produto:", err);
      alert(
        `Não foi possível salvar o produto: ${err.message || "verifique as permissões do Firestore."}`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {product ? "Editar Produto" : "Cadastrar Novo Produto"}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do Produto *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Base Líquida Velvet"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Marca
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ex: Boca Rosa, Bruna Tavares..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-rose-500"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Preço de Custo (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0,00"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Preço de Venda (R$) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="0,00"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Data de Validade (Opcional)
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link da Foto (Opcional)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Variações / Tons */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-rose-600" />
                Tons / Variações e Estoque Inicial *
              </label>
              <button
                type="button"
                onClick={handleAddVariation}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Tom
              </button>
            </div>

            <div className="space-y-2">
              {variations.map((v) => (
                <div key={v.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={v.name}
                    onChange={(e) =>
                      handleVariationChange(v.id, "name", e.target.value)
                    }
                    placeholder="Nome do tom (ex: Cor 02, Rosa Antigo)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
                  />
                  <div className="w-28">
                    <input
                      type="number"
                      min="0"
                      required
                      value={v.stock}
                      onChange={(e) =>
                        handleVariationChange(v.id, "stock", e.target.value)
                      }
                      placeholder="Qtd"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-center font-semibold focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  {variations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveVariation(v.id)}
                      className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60 cursor-pointer"
            >
              {saving
                ? "Salvando..."
                : product
                  ? "Salvar Alterações"
                  : "Cadastrar Produto"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   ABA DE PEDIDOS (DONA)
   ============================================================================ */
function OwnerOrdersTab({ orders, onOpenNewOrder, onEditOrder }) {
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pago' | 'não pago' | 'entregue' | 'cancelado'
  const [searchTerm, setSearchTerm] = useState("");
  const [refundingId, setRefundingId] = useState(null);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [statusFeedback, setStatusFeedback] = useState("");

  // Listener de mudança de status do pedido
  const handleOrderStatusChange = async (order, nextStatus) => {
    const normalized = normalizeOrderStatus(order?.status);
    if (!order?.id || normalized === "cancelado") return;
    setUpdatingStatusId(order.id);
    setStatusFeedback("");

    try {
      const updatePayload = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === "entregue") {
        updatePayload.deliveredAt = serverTimestamp();
      }

      await updateDoc(doc(db, "orders", order.id), updatePayload);

      if (nextStatus === "entregue") {
        setStatusFeedback(
          statusFilter !== "all" && statusFilter !== "entregue"
            ? `Pedido #${order.id.slice(-6).toUpperCase()} marcado como entregue e movido para o filtro "Entregue".`
            : `Pedido #${order.id.slice(-6).toUpperCase()} marcado como entregue.`,
        );
      }
    } catch (err) {
      console.error("Erro ao atualizar status do pedido:", err);
      alert("Não foi possível atualizar o status do pedido.");
    } finally {
      setUpdatingStatusId(null);
    }
  };

  useEffect(() => {
    if (!statusFeedback) return;
    const timer = setTimeout(() => setStatusFeedback(""), 4000);
    return () => clearTimeout(timer);
  }, [statusFeedback]);

  // Contagem de pedidos por status ("all" inclui literalmente todos os pedidos)
  const orderCounts = useMemo(() => {
    let pago = 0;
    let naoPago = 0;
    let entregue = 0;
    let cancelado = 0;

    orders.forEach((o) => {
      const normalizedStatus = normalizeOrderStatus(o.status);
      if (normalizedStatus === "pago") pago += 1;
      else if (normalizedStatus === "não pago") naoPago += 1;
      else if (normalizedStatus === "entregue") entregue += 1;
      else if (normalizedStatus === "cancelado") cancelado += 1;
    });

    return {
      all: orders.length,
      pago,
      naoPago,
      entregue,
      cancelado,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const normalizedStatus = normalizeOrderStatus(o.status);

      // No filtro "all", exibe literalmente todos os pedidos independente do status
      if (statusFilter !== "all" && normalizedStatus !== statusFilter) {
        return false;
      }

      const q = searchTerm.trim().toLowerCase();
      if (!q) return true;
      return (
        o.sellerName?.toLowerCase().includes(q) ||
        o.clientName?.toLowerCase().includes(q) ||
        o.paymentMethod?.toLowerCase().includes(q) ||
        (o.items || []).some((i) => i.productName?.toLowerCase().includes(q))
      );
    });
  }, [orders, statusFilter, searchTerm]);

  const handleCancelOrder = async (order) => {
    if (normalizeOrderStatus(order.status) === "cancelado") return;
    if (
      !window.confirm(
        "Cancelar/reembolsar este pedido? Os itens vendidos voltarão automaticamente para o estoque.",
      )
    ) {
      return;
    }

    setRefundingId(order.id);
    setStatusFeedback("");
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", order.id);
        const orderSnap = await transaction.get(orderRef);
        if (
          !orderSnap.exists() ||
          normalizeOrderStatus(orderSnap.data().status) === "cancelado"
        ) {
          throw new Error("Pedido já cancelado ou reembolsado.");
        }

        const uniqueProductIds = [
          ...new Set((order.items || []).map((i) => i.productId)),
        ];
        const productMap = new Map();

        for (const pid of uniqueProductIds) {
          const pRef = doc(db, "products", pid);
          const pSnap = await transaction.get(pRef);
          if (pSnap.exists()) {
            productMap.set(pid, { ref: pRef, data: pSnap.data() });
          }
        }

        for (const item of order.items || []) {
          const entry = productMap.get(item.productId);
          if (!entry) continue;
          const variations = [...(entry.data.variations || [])];
          const idx = variations.findIndex((v) => v.id === item.variationId);
          if (idx !== -1) {
            variations[idx] = {
              ...variations[idx],
              stock:
                Number(variations[idx].stock || 0) + Number(item.quantity || 0),
            };
            entry.data = { ...entry.data, variations };
          }
        }

        for (const entry of productMap.values()) {
          transaction.update(entry.ref, {
            variations: entry.data.variations,
            updatedAt: serverTimestamp(),
          });
        }

        transaction.update(orderRef, {
          status: "cancelado",
          canceledAt: serverTimestamp(),
        });
      });

      setStatusFeedback(
        statusFilter !== "all" && statusFilter !== "cancelado"
          ? `Pedido #${order.id.slice(-6).toUpperCase()} cancelado/reembolsado e movido para o filtro "Cancelados".`
          : `Pedido #${order.id.slice(-6).toUpperCase()} cancelado/reembolsado e estoque estornado.`,
      );
    } catch (err) {
      console.error("Erro ao cancelar pedido:", err);
      alert(err.message || "Erro ao estornar pedido.");
    } finally {
      setRefundingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Histórico Geral de Pedidos
          </h2>
          <p className="text-xs text-slate-500">
            Consulte todas as vendas registradas, altere o status, edite ou
            adicione um novo pedido.
          </p>
        </div>
        <button
          onClick={onOpenNewOrder}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Adicionar Pedido</span>
        </button>
      </div>

      {statusFeedback && (
        <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-xs font-semibold text-sky-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
            <span>{statusFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFeedback("")}
            className="text-sky-600 hover:text-sky-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por vendedora, cliente ou produto..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all", label: `Todos (${orderCounts.all})` },
            { id: "pago", label: `Pago (${orderCounts.pago})` },
            { id: "não pago", label: `Não pago (${orderCounts.naoPago})` },
            { id: "entregue", label: `Entregue (${orderCounts.entregue})` },
            {
              id: "cancelado",
              label: `Cancelados (${orderCounts.cancelado})`,
            },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => setStatusFilter(s.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                statusFilter === s.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Pedidos */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">
            Nenhum pedido encontrado neste filtro
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {statusFilter === "entregue"
              ? "Nenhum pedido foi marcado como entregue ainda."
              : statusFilter === "cancelado"
                ? "Nenhum pedido cancelado ou reembolsado encontrado."
                : "As vendas feitas pelas vendedoras ou por você aparecerão aqui automaticamente."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const currentStatus = normalizeOrderStatus(order.status);
            const isCanceled = currentStatus === "cancelado";
            const statusMeta =
              ORDER_STATUS_OPTIONS.find((opt) => opt.id === currentStatus) ||
              ORDER_STATUS_OPTIONS[0];
            const discountVal = Number(order.discountAmount || 0);

            return (
              <div
                key={order.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 transition ${
                  isCanceled
                    ? "border-slate-200 opacity-75"
                    : "border-slate-200 shadow-xs"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                      #{order.id.slice(-6).toUpperCase()}
                    </span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {formatDateTime(order.createdAt)}
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700">
                      Vendedora: {order.sellerName}
                    </span>
                    {order.clientName && (
                      <span className="text-xs text-slate-600">
                        • Cliente: <strong>{order.clientName}</strong>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                      {order.paymentMethod}
                    </span>

                    {isCanceled ? (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-red-100 text-red-700">
                        {order.status === "reembolsado"
                          ? "Reembolsado"
                          : "Cancelado"}
                      </span>
                    ) : (
                      <>
                        <select
                          aria-label="Status do pedido"
                          disabled={updatingStatusId === order.id}
                          value={currentStatus}
                          onChange={(e) =>
                            handleOrderStatusChange(order, e.target.value)
                          }
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg border focus:outline-none cursor-pointer transition ${statusMeta.selectClass}`}
                        >
                          {ORDER_STATUS_OPTIONS.map((opt) => (
                            <option
                              key={opt.id}
                              value={opt.id}
                              className="bg-white text-slate-800"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => onEditOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          disabled={refundingId === order.id}
                          onClick={() => handleCancelOrder(order)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Estornar</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-1">
                    {(order.items || []).map((item, idx) => (
                      <p key={idx} className="text-xs text-slate-700">
                        <strong className="text-slate-900">
                          {item.quantity}x
                        </strong>{" "}
                        {item.productName}{" "}
                        <span className="text-slate-500">
                          ({item.variationName})
                        </span>{" "}
                        — {formatCurrency(item.unitPrice * item.quantity)}
                      </p>
                    ))}
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    {discountVal > 0 && (
                      <p className="text-[11px] text-emerald-700 font-semibold mb-0.5">
                        Subtotal:{" "}
                        {formatCurrency(
                          order.subtotalAmount ??
                            Number(order.totalAmount || 0) + discountVal,
                        )}{" "}
                        • Desconto: -{formatCurrency(discountVal)}
                        {order.discountType === "percent" &&
                        order.discountInput
                          ? ` (${order.discountInput}%)`
                          : ""}
                      </p>
                    )}
                    <p className="text-xs text-slate-500">Total do Pedido</p>
                    <p className="text-lg font-extrabold text-slate-900">
                      {formatCurrency(order.totalAmount)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   ABA DE EQUIPE / CADASTRO E REMOÇÃO DE FUNCIONÁRIAS (SOMENTE DONA)
   ============================================================================ */
function OwnerTeamTab({ currentUser, salespersons }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const handleAddSeller = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!name.trim() || !normalizedEmail || password.length < 4) {
      setError("Preencha nome, e-mail e uma senha de pelo menos 4 caracteres.");
      return;
    }

    if (salespersons.some((s) => s.email?.toLowerCase() === normalizedEmail)) {
      setError("Já existe uma vendedora cadastrada com este e-mail.");
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, "users"), {
        name: name.trim(),
        email: normalizedEmail,
        phone: phone.trim(),
        password,
        role: "vendedora",
        active: true,
        createdAt: serverTimestamp(),
      });
      setName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setSuccess(
        "Vendedora cadastrada com sucesso! Ela já pode acessar com o e-mail e senha.",
      );
    } catch (err) {
      console.error(err);
      setError("Erro ao cadastrar vendedora.");
    } finally {
      setSaving(false);
    }
  };

  const toggleSellerActive = async (seller) => {
    if (currentUser?.role !== "dona") return;
    await updateDoc(doc(db, "users", seller.id), {
      active: seller.active === false ? true : false,
    });
  };

  const handleDeleteSeller = async (seller) => {
    if (currentUser?.role !== "dona") {
      setError("Apenas a conta da proprietária pode remover vendedoras.");
      return;
    }
    if (
      !window.confirm(
        `Deseja remover permanentemente a vendedora "${seller.name}"? Esta ação não pode ser desfeita.`,
      )
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setDeletingId(seller.id);
    try {
      await deleteDoc(doc(db, "users", seller.id));
      setSuccess(`Vendedora "${seller.name}" removida com sucesso.`);
    } catch (err) {
      console.error("Erro ao remover vendedora:", err);
      setError("Não foi possível remover a vendedora.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Formulário para Adicionar Nova Funcionária */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs self-start">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-1">
          <UserPlus className="w-5 h-5 text-rose-600" />
          Adicionar Funcionária
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Crie um acesso individual para uma nova vendedora da loja.
        </p>

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
            {success}
          </div>
        )}

        <form onSubmit={handleAddSeller} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome da Vendedora *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Camila Rocha"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              E-mail de Acesso *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="camila@lumibeauty.com"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Telefone / WhatsApp
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha Individual *
            </label>
            <input
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 4 caracteres"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? "Cadastrando..." : "Cadastrar Vendedora"}
          </button>
        </form>
      </div>

      {/* Lista de Funcionárias */}
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden self-start">
        <div className="p-5 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">
            Equipe Cadastrada ({salespersons.length})
          </h3>
          <p className="text-xs text-slate-500">
            Vendedoras também podem criar o próprio cadastro na tela inicial do
            site.
          </p>
        </div>

        {salespersons.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">
              Nenhuma funcionária cadastrada
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Use o formulário ao lado para adicionar sua equipe.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {salespersons.map((seller) => {
              const isActive = seller.active !== false;
              return (
                <div
                  key={seller.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">
                        {seller.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {isActive ? "Ativa" : "Desativada"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Login:{" "}
                      <span className="font-medium text-slate-700">
                        {seller.email}
                      </span>
                      {seller.phone && ` • ${seller.phone}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => toggleSellerActive(seller)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        isActive
                          ? "border-slate-200 text-slate-600 hover:bg-slate-50"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      {isActive ? "Desativar Acesso" : "Reativar Acesso"}
                    </button>

                    {currentUser?.role === "dona" && (
                      <button
                        type="button"
                        disabled={deletingId === seller.id}
                        onClick={() => handleDeleteSeller(seller)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-red-200 text-red-600 hover:bg-red-50 transition disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {deletingId === seller.id
                            ? "Removendo..."
                            : "Remover"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   MODAL DE NOVO / EDIÇÃO DE PEDIDO (USADO PELA DONA E PELA VENDEDORA)
   ============================================================================ */
function NewOrderModal({
  currentUser,
  salespersons = [],
  products,
  editingOrder = null,
  onClose,
}) {
  const isOwner = currentUser.role === "dona";
  const isEditing = Boolean(editingOrder);

  // Calcula o limite máximo disponível por item considerando as unidades já reservadas no pedido em edição
  const getEffectiveMaxStock = (productId, variationId, fallbackStock = 0) => {
    const product = products.find((p) => p.id === productId);
    const variation = (product?.variations || []).find(
      (v) => v.id === variationId,
    );
    const currentDbStock = variation
      ? Number(variation.stock || 0)
      : Number(fallbackStock || 0);
    const originalReservedQty = (editingOrder?.items || [])
      .filter(
        (i) => i.productId === productId && i.variationId === variationId,
      )
      .reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    return currentDbStock + originalReservedQty;
  };

  const [selectedSellerId, setSelectedSellerId] = useState(() => {
    if (!isOwner) return currentUser.id;
    if (!editingOrder) return "owner";
    return editingOrder.sellerRole === "dona"
      ? "owner"
      : editingOrder.sellerId || "owner";
  });
  const [clientName, setClientName] = useState(editingOrder?.clientName || "");
  const [paymentMethod, setPaymentMethod] = useState(
    editingOrder?.paymentMethod || "Pix",
  );
  const [orderStatus, setOrderStatus] = useState(() =>
    editingOrder ? normalizeOrderStatus(editingOrder.status) : "pago",
  );
  const [discountType, setDiscountType] = useState(
    editingOrder?.discountType || "fixed",
  );
  const [discountValue, setDiscountValue] = useState(() => {
    const amt = Number(editingOrder?.discountAmount || 0);
    if (amt <= 0) return "";
    if (
      editingOrder?.discountType === "percent" &&
      Number(editingOrder?.discountInput) > 0
    ) {
      return String(editingOrder.discountInput);
    }
    return String(amt);
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [cart, setCart] = useState(() => {
    if (!editingOrder?.items) return [];
    return editingOrder.items.map((item) => ({
      ...item,
      unitPrice: Number(item.unitPrice || 0),
      unitCost: Number(item.unitCost || 0),
      quantity: Number(item.quantity || 1),
      maxStock: getEffectiveMaxStock(
        item.productId,
        item.variationId,
        item.quantity,
      ),
    }));
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const availableProducts = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.brand?.toLowerCase().includes(q) ||
        (p.variations || []).some((v) => v.name?.toLowerCase().includes(q)),
    );
  }, [products, searchTerm]);

  const handleAddToCart = (product, variation) => {
    const maxStock = getEffectiveMaxStock(
      product.id,
      variation.id,
      variation.stock,
    );
    if (maxStock <= 0) return;

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.productId === product.id && i.variationId === variation.id,
      );
      if (existingIdx !== -1) {
        const nextQty = prev[existingIdx].quantity + 1;
        if (nextQty > maxStock) return prev;
        const copy = [...prev];
        copy[existingIdx] = {
          ...copy[existingIdx],
          maxStock,
          quantity: nextQty,
        };
        return copy;
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          variationId: variation.id,
          variationName: variation.name,
          unitPrice: Number(product.salePrice || 0),
          unitCost: Number(product.costPrice || 0),
          maxStock,
          quantity: 1,
        },
      ];
    });
  };

  const handleUpdateQty = (index, delta) => {
    setCart((prev) => {
      const copy = [...prev];
      const item = copy[index];
      const effectiveMax = getEffectiveMaxStock(
        item.productId,
        item.variationId,
        item.maxStock,
      );
      const next = item.quantity + delta;
      if (next <= 0) {
        copy.splice(index, 1);
      } else if (next <= effectiveMax) {
        copy[index] = { ...item, maxStock: effectiveMax, quantity: next };
      }
      return copy;
    });
  };

  const subtotalAmount = cart.reduce(
    (acc, item) => acc + item.unitPrice * item.quantity,
    0,
  );
  const rawProfit = cart.reduce(
    (acc, item) => acc + (item.unitPrice - item.unitCost) * item.quantity,
    0,
  );

  const parsedDiscountInput = Math.max(0, Number(discountValue) || 0);
  const rawDiscountAmount =
    discountType === "percent"
      ? subtotalAmount * (Math.min(100, parsedDiscountInput) / 100)
      : parsedDiscountInput;
  const discountAmount = Math.min(
    subtotalAmount,
    Math.round(rawDiscountAmount * 100) / 100,
  );

  const totalAmount = Math.max(
    0,
    Math.round((subtotalAmount - discountAmount) * 100) / 100,
  );
  const totalProfit = Math.round((rawProfit - discountAmount) * 100) / 100;

  const handleFinalizeOrder = async () => {
    if (cart.length === 0) return;
    setError("");
    setSubmitting(true);

    try {
      let sellerId = currentUser.id;
      let sellerName = currentUser.name;
      let sellerRole = currentUser.role;

      if (isOwner) {
        if (selectedSellerId === "owner") {
          sellerId =
            editingOrder?.sellerRole === "dona"
              ? editingOrder.sellerId
              : currentUser.id;
          sellerName =
            editingOrder?.sellerRole === "dona"
              ? editingOrder.sellerName
              : currentUser.name;
          sellerRole = "dona";
        } else {
          const chosen = salespersons.find((s) => s.id === selectedSellerId);
          if (chosen) {
            sellerId = chosen.id;
            sellerName = chosen.name;
            sellerRole = "vendedora";
          } else if (
            editingOrder &&
            editingOrder.sellerId === selectedSellerId
          ) {
            sellerId = editingOrder.sellerId;
            sellerName = editingOrder.sellerName;
            sellerRole = editingOrder.sellerRole || "vendedora";
          }
        }
      } else if (editingOrder) {
        sellerId = editingOrder.sellerId;
        sellerName = editingOrder.sellerName;
        sellerRole = editingOrder.sellerRole;
      }

      await runTransaction(db, async (transaction) => {
        let originalItems = [];

        if (isEditing) {
          const existingOrderRef = doc(db, "orders", editingOrder.id);
          const existingOrderSnap = await transaction.get(existingOrderRef);
          if (!existingOrderSnap.exists()) {
            throw new Error("O pedido em edição não foi encontrado.");
          }
          if (
            normalizeOrderStatus(existingOrderSnap.data().status) ===
            "cancelado"
          ) {
            throw new Error(
              "Não é possível editar um pedido que já foi cancelado ou reembolsado.",
            );
          }
          originalItems = existingOrderSnap.data().items || [];
        }

        const uniqueProductIds = [
          ...new Set([
            ...originalItems.map((i) => i.productId),
            ...cart.map((i) => i.productId),
          ]),
        ];
        const productMap = new Map();

        for (const pid of uniqueProductIds) {
          const pRef = doc(db, "products", pid);
          const pSnap = await transaction.get(pRef);
          if (pSnap.exists()) {
            productMap.set(pid, { ref: pRef, data: pSnap.data() });
          } else if (cart.some((c) => c.productId === pid)) {
            throw new Error("Um dos produtos selecionados não foi encontrado.");
          }
        }

        // 1. Devolve ao estoque os itens antigos (caso seja edição)
        for (const oldItem of originalItems) {
          const entry = productMap.get(oldItem.productId);
          if (!entry) continue;
          const variations = [...(entry.data.variations || [])];
          const vIdx = variations.findIndex((v) => v.id === oldItem.variationId);
          if (vIdx !== -1) {
            variations[vIdx] = {
              ...variations[vIdx],
              stock:
                Number(variations[vIdx].stock || 0) +
                Number(oldItem.quantity || 0),
            };
            entry.data = { ...entry.data, variations };
          }
        }

        // 2. Valida e desconta do estoque os itens atuais do carrinho
        for (const item of cart) {
          const entry = productMap.get(item.productId);
          if (!entry) {
            throw new Error(`Produto "${item.productName}" não encontrado.`);
          }
          const variations = [...(entry.data.variations || [])];
          const vIdx = variations.findIndex((v) => v.id === item.variationId);
          if (vIdx === -1) {
            throw new Error(`Tom "${item.variationName}" não encontrado.`);
          }
          if (Number(variations[vIdx].stock || 0) < item.quantity) {
            throw new Error(
              `Estoque insuficiente para ${item.productName} (${item.variationName}).`,
            );
          }
          variations[vIdx] = {
            ...variations[vIdx],
            stock: Number(variations[vIdx].stock || 0) - item.quantity,
          };
          entry.data = { ...entry.data, variations };
        }

        // Atualiza apenas o estoque das variações sem alterar o preço cadastrado do produto
        for (const entry of productMap.values()) {
          transaction.update(entry.ref, {
            variations: entry.data.variations,
            updatedAt: serverTimestamp(),
          });
        }

        const orderPayload = {
          sellerId,
          sellerName,
          sellerRole,
          clientName: clientName.trim(),
          paymentMethod,
          items: cart.map(({ maxStock, ...rest }) => rest),
          subtotalAmount,
          discountAmount,
          discountType: discountAmount > 0 ? discountType : null,
          discountInput: discountAmount > 0 ? parsedDiscountInput : 0,
          totalAmount,
          totalProfit,
          status: orderStatus,
        };

        if (isEditing) {
          const orderRef = doc(db, "orders", editingOrder.id);
          if (
            orderStatus === "entregue" &&
            normalizeOrderStatus(editingOrder.status) !== "entregue"
          ) {
            orderPayload.deliveredAt = serverTimestamp();
          }
          transaction.update(orderRef, {
            ...orderPayload,
            updatedAt: serverTimestamp(),
          });
        } else {
          const newOrderRef = doc(collection(db, "orders"));
          transaction.set(newOrderRef, {
            ...orderPayload,
            createdAt: serverTimestamp(),
          });
        }
      });

      onClose();
    } catch (err) {
      console.error("Erro ao salvar pedido:", err);
      setError(err.message || "Não foi possível salvar o pedido.");
    } finally {
      setSubmitting(false);
    }
  };

  const statusButtons = isEditing
    ? [
        { id: "pago", label: "Pago" },
        { id: "não pago", label: "Não pago" },
        { id: "entregue", label: "Entregue" },
      ]
    : [
        { id: "pago", label: "Pago" },
        { id: "não pago", label: "Não pago" },
      ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-6">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {isEditing
                ? `Editar Pedido #${editingOrder.id.slice(-6).toUpperCase()}`
                : "Registrar Novo Pedido"}
            </h3>
            <p className="text-xs text-slate-500">
              {isEditing
                ? "Altere itens, quantidades, desconto ou dados; o estoque será recalculado automaticamente."
                : "O estoque será descontado automaticamente ao finalizar."}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 max-h-[82vh] overflow-y-auto">
          {/* Coluna Esquerda: Seleção de Produtos */}
          <div className="lg:col-span-3 p-5 border-b lg:border-b-0 lg:border-r border-slate-100 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar produto ou tom..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
              {availableProducts.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Nenhum produto disponível.
                </p>
              ) : (
                availableProducts.map((product) => (
                  <div
                    key={product.id}
                    className="p-3 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {product.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {product.brand}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-rose-600">
                        {formatCurrency(product.salePrice)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(product.variations || []).map((v) => {
                        const effectiveStock = getEffectiveMaxStock(
                          product.id,
                          v.id,
                          v.stock,
                        );
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={effectiveStock <= 0}
                            onClick={() => handleAddToCart(product, v)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                              effectiveStock > 0
                                ? "bg-white border-slate-200 hover:border-rose-400 hover:bg-rose-50 text-slate-800"
                                : "bg-slate-100 border-slate-100 text-slate-400 cursor-not-allowed line-through"
                            }`}
                          >
                            {v.name} ({effectiveStock})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Coluna Direita: Resumo do Pedido */}
          <div className="lg:col-span-2 p-5 bg-slate-50/70 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              {isOwner && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Responsável pelo Atendimento
                  </label>
                  <select
                    value={selectedSellerId}
                    onChange={(e) => setSelectedSellerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-rose-500"
                  >
                    <option value="owner">
                      Venda Direta ({currentUser.name} - Dona)
                    </option>
                    {salespersons
                      .filter(
                        (s) =>
                          s.active !== false || s.id === editingOrder?.sellerId,
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          Vendedora: {s.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da Cliente (Opcional)
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: Ana Paula"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Forma de Pagamento
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id)}
                      className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        paymentMethod === pm.id
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isEditing ? "Status do Pedido" : "Status do Pagamento"}
                </label>
                <div
                  className={`grid ${isEditing ? "grid-cols-3" : "grid-cols-2"} gap-1.5`}
                >
                  {statusButtons.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderStatus(st.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        orderStatus === st.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Desconto no Pedido (sem alterar o preço cadastrado do item) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Desconto no Pedido (Opcional)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDiscountType("fixed")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        discountType === "fixed"
                          ? "bg-rose-600 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      R$
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType("percent")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        discountType === "percent"
                          ? "bg-rose-600 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={discountType === "percent" ? "100" : undefined}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={
                      discountType === "fixed" ? "0,00" : "Ex: 10 (%)"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {/* Itens no Carrinho */}
              <div>
                <p className="text-xs font-bold text-slate-800 mb-2">
                  Itens Selecionados ({cart.length})
                </p>
                {cart.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                    Clique nos tons ao lado para adicionar ao pedido.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {cart.map((item, idx) => (
                      <div
                        key={`${item.productId}_${item.variationId}`}
                        className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.productName}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {item.variationName} •{" "}
                            {formatCurrency(item.unitPrice)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(idx, -1)}
                            className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(idx, 1)}
                            className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              {error && (
                <p className="text-xs font-medium text-red-600 bg-red-50 p-2 rounded-lg">
                  {error}
                </p>
              )}

              {discountAmount > 0 && (
                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span>{formatCurrency(subtotalAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between text-emerald-700 font-semibold">
                    <span>
                      Desconto{" "}
                      {discountType === "percent"
                        ? `(${Math.min(100, parsedDiscountInput)}%)`
                        : ""}
                    </span>
                    <span>-{formatCurrency(discountAmount)}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Total a Pagar
                </span>
                <span className="text-xl font-extrabold text-slate-900">
                  {formatCurrency(totalAmount)}
                </span>
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={handleFinalizeOrder}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? "Salvando..."
                  : isEditing
                    ? "Salvar Alterações"
                    : "Confirmar Pedido"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   PAINEL DA VENDEDORA (FUNCIONÁRIA)
   ============================================================================ */
function SalespersonPortal({ currentUser, products, orders, onLogout }) {
  const [activeTab, setActiveTab] = useState("catalog"); // 'catalog' | 'my-sales'
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todas");
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== "Todas" && p.category !== selectedCategory)
        return false;
      const q = searchTerm.toLowerCase();
      if (!q) return true;
      return (
        p.name?.toLowerCase().includes(q) ||
        p.brand?.toLowerCase().includes(q) ||
        (p.variations || []).some((v) => v.name?.toLowerCase().includes(q))
      );
    });
  }, [products, searchTerm, selectedCategory]);

  const myOrders = useMemo(() => {
    return orders.filter(
      (o) =>
        o.sellerId === currentUser.id &&
        normalizeOrderStatus(o.status) !== "cancelado",
    );
  }, [orders, currentUser.id]);

  const myStats = useMemo(() => {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const todayStr = now.toDateString();

    let todayClients = 0;
    let monthClients = 0;
    let monthRevenue = 0;

    myOrders.forEach((o) => {
      const d = parseDate(o.createdAt);
      if (d.toDateString() === todayStr) todayClients += 1;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (key === currentMonth) {
        monthClients += 1;
        monthRevenue += Number(o.totalAmount || 0);
      }
    });

    return { todayClients, monthClients, monthRevenue };
  }, [myOrders]);

  const handleOpenNewSale = () => {
    setEditingOrder(null);
    setIsOrderModalOpen(true);
  };

  const handleOpenEditSale = (order) => {
    setEditingOrder(order);
    setIsOrderModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-pink-500 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg tracking-tight text-slate-900">
                  Lumi Beauty
                </span>
                <span className="px-2 py-0.5 text-[11px] font-bold uppercase rounded-full bg-pink-100 text-pink-700">
                  Vendedora
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">
                Olá, {currentUser.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={handleOpenNewSale}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Nova Venda</span>
            </button>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs sm:text-sm font-medium transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Abas da Vendedora */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-2">
          <button
            onClick={() => setActiveTab("catalog")}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition cursor-pointer ${
              activeTab === "catalog"
                ? "border-rose-600 text-rose-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Produtos, Preços & Estoque</span>
          </button>
          <button
            onClick={() => setActiveTab("my-sales")}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition cursor-pointer ${
              activeTab === "my-sales"
                ? "border-rose-600 text-rose-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Meus Atendimentos ({myStats.monthClients})</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === "catalog" ? (
          <>
            {/* Busca e Filtro por Categoria */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Consultar produto, marca ou tom no estoque..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {["Todas", ...CATEGORIES].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-rose-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Grade de Produtos para Consulta */}
            {filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  Nenhum produto encontrado
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Aguarde o cadastro de produtos pela proprietária ou ajuste sua
                  busca.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProducts.map((product) => {
                  const totalStock = (product.variations || []).reduce(
                    (acc, v) => acc + Number(v.stock || 0),
                    0,
                  );

                  return (
                    <div
                      key={product.id}
                      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="p-4 flex gap-3.5 border-b border-slate-100">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                              <Sparkles className="w-6 h-6" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="text-[11px] font-bold uppercase text-rose-600">
                              {product.brand || "Lumi Beauty"}
                            </span>
                            <h3 className="font-bold text-slate-900 text-sm truncate">
                              {product.name}
                            </h3>
                            <p className="text-lg font-extrabold text-slate-900 mt-1">
                              {formatCurrency(product.salePrice)}
                            </p>
                          </div>
                        </div>

                        <div className="p-4 space-y-2">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="font-semibold">
                              Disponibilidade por Tom
                            </span>
                            <span
                              className={`font-bold ${
                                totalStock > 0
                                  ? "text-emerald-600"
                                  : "text-red-600"
                              }`}
                            >
                              {totalStock} un. em loja
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {(product.variations || []).map((v) => {
                              const stock = Number(v.stock || 0);
                              return (
                                <div
                                  key={v.id}
                                  className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50 text-xs"
                                >
                                  <span className="font-medium text-slate-800">
                                    {v.name}
                                  </span>
                                  <span
                                    className={`font-bold px-2 py-0.5 rounded-md ${
                                      stock === 0
                                        ? "bg-red-100 text-red-700"
                                        : stock <= 3
                                          ? "bg-amber-100 text-amber-700"
                                          : "bg-emerald-100 text-emerald-700"
                                    }`}
                                  >
                                    {stock === 0 ? "Esgotado" : `${stock} un.`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="px-4 py-3 bg-slate-50 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={totalStock === 0}
                          onClick={handleOpenNewSale}
                          className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
                        >
                          {totalStock === 0 ? "Sem Estoque" : "Registrar Venda"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* Aba Meus Atendimentos */
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Clientes Hoje
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {myStats.todayClients}
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Clientes Atendidos no Mês
                </p>
                <p className="text-2xl font-extrabold text-rose-600 mt-1">
                  {myStats.monthClients}
                </p>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200">
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Total Vendido no Mês
                </p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {formatCurrency(myStats.monthRevenue)}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 sm:px-5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  Minhas Vendas Recentes
                </h3>
              </div>
              {myOrders.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Você ainda não registrou nenhuma venda.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myOrders.map((o) => {
                    const normalizedStatus = normalizeOrderStatus(o.status);
                    const statusMeta =
                      ORDER_STATUS_OPTIONS.find(
                        (opt) => opt.id === normalizedStatus,
                      ) || ORDER_STATUS_OPTIONS[0];
                    const discountVal = Number(o.discountAmount || 0);

                    return (
                      <div
                        key={o.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-bold text-slate-900">
                              {formatDateTime(o.createdAt)} • {o.paymentMethod}
                              {o.clientName && ` • Cliente: ${o.clientName}`}
                            </p>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {(o.items || [])
                              .map(
                                (i) =>
                                  `${i.quantity}x ${i.productName} (${i.variationName})`,
                              )
                              .join(", ")}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 self-start sm:self-auto">
                          <div className="text-left sm:text-right">
                            {discountVal > 0 && (
                              <p className="text-[11px] font-semibold text-emerald-700">
                                Desc.: -{formatCurrency(discountVal)}
                              </p>
                            )}
                            <span className="text-sm font-extrabold text-slate-900">
                              {formatCurrency(o.totalAmount)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenEditSale(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {isOrderModalOpen && (
        <NewOrderModal
          currentUser={currentUser}
          products={products}
          editingOrder={editingOrder}
          onClose={() => {
            setIsOrderModalOpen(false);
            setEditingOrder(null);
          }}
        />
      )}
    </div>
  );
}
