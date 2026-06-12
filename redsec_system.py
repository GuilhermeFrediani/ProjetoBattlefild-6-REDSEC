import sqlite3
import json
import os
import random
from datetime import datetime

class RedsecSystem:
    def __init__(self, db_path="redsec.db"):
        self.db_path = db_path
        self.init_db()

    def get_conn(self):
        return sqlite3.connect(self.db_path)

    def init_db(self):
        """Inicializa o banco de dados portátil se não existir."""
        with self.get_conn() as conn:
            cursor = conn.cursor()
            conn.execute("""
            CREATE TABLE IF NOT EXISTS weapons (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                damage INTEGER,
                fire_rate INTEGER,
                range INTEGER,
                accuracy INTEGER,
                mobility INTEGER,
                description TEXT,
                meta_tier TEXT,
                source_url TEXT
            )""")
            conn.execute("""
            CREATE TABLE IF NOT EXISTS attachments (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                slot TEXT NOT NULL,
                effects TEXT,
                description TEXT,
                source_url TEXT
            )""")
            conn.execute("""
            CREATE TABLE IF NOT EXISTS weapon_builds (
                id TEXT PRIMARY KEY,
                weapon_id TEXT NOT NULL,
                build_name TEXT NOT NULL,
                attachments_config TEXT,
                description TEXT,
                user_rating REAL DEFAULT 0.0,
                meta_status TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (weapon_id) REFERENCES weapons(id)
            )""")
            conn.execute("""
            CREATE TABLE IF NOT EXISTS sources (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT,
                content_cache TEXT,
                last_fetched DATETIME DEFAULT CURRENT_TIMESTAMP
            )""")
            conn.commit()

    def add_weapon(self, weapon_data):
        with self.get_conn() as conn:
            conn.execute("""
            INSERT OR REPLACE INTO weapons (id, name, type, damage, fire_rate, range, accuracy, mobility, description, meta_tier, source_url)
            VALUES (:id, :name, :type, :damage, :fire_rate, :range, :accuracy, :mobility, :description, :meta_tier, :source_url)
            """, weapon_data)
            conn.commit()

    def add_attachment(self, att_data):
        if isinstance(att_data.get("effects"), dict):
            att_data["effects"] = json.dumps(att_data["effects"])
        with self.get_conn() as conn:
            conn.execute("""
            INSERT OR REPLACE INTO attachments (id, name, slot, effects, description, source_url)
            VALUES (:id, :name, :slot, :effects, :description, :source_url)
            """, att_data)
            conn.commit()

    def create_build(self, build_data):
        if isinstance(build_data.get("attachments_config"), dict):
            build_data["attachments_config"] = json.dumps(build_data["attachments_config"])
        with self.get_conn() as conn:
            conn.execute("""
            INSERT OR REPLACE INTO weapon_builds (id, weapon_id, build_name, attachments_config, description, user_rating, meta_status)
            VALUES (:id, :weapon_id, :build_name, :attachments_config, :description, :user_rating, :meta_status)
            """, build_data)
            conn.commit()

    def query_weapon(self, name_or_id):
        with self.get_conn() as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM weapons WHERE id = ? OR name LIKE ?", (name_or_id, f"%{name_or_id}%"))
            weapon = cursor.fetchone()
            if not weapon:
                return None
            
            weapon_dict = dict(weapon)
            cursor.execute("SELECT * FROM weapon_builds WHERE weapon_id = ?", (weapon_dict["id"],))
            builds = [dict(b) for b in cursor.fetchall()]
            for b in builds:
                if b["attachments_config"]:
                    b["attachments_config"] = json.loads(b["attachments_config"])
            weapon_dict["builds"] = builds
            return weapon_dict

    def export_to_json(self, filepath="redsec_backup.json"):
        """Exporta todo o banco de dados para um arquivo JSON portátil."""
        data = {}
        with self.get_conn() as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            for table in ["weapons", "attachments", "weapon_builds", "sources"]:
                cursor.execute(f"SELECT * FROM {table}")
                data[table] = [dict(row) for row in cursor.fetchall()]
        
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4, ensure_ascii=False)
        print(f"Banco de dados exportado com sucesso para: {filepath}")

    def import_from_json(self, filepath="redsec_backup.json"):
        """Importa dados de um arquivo JSON portátil para o SQLite."""
        if not os.path.exists(filepath):
            print(f"Erro: Arquivo {filepath} não encontrado.")
            return False
        with open(filepath, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        with self.get_conn() as conn:
            for table, rows in data.items():
                if not rows:
                    continue
                columns = rows[0].keys()
                placeholders = ", ".join([f":{col}" for col in columns])
                query = f"INSERT OR REPLACE INTO {table} ({', '.join(columns)}) VALUES ({placeholders})"
                conn.executemany(query, rows)
            conn.commit()
        print("Dados importados com sucesso!")
        return True

# Nova estrutura oficial do Conselho Técnico de 5 Bots
class TechnicalCouncil:
    def __init__(self):
        self.bots = [
            {
                "id": "The First Principles Thinker",
                "role": "Reconstrói a solução de build partindo das verdades e estatísticas fundamentais do zero, ignorando preconceitos comunitários."
            },
            {
                "id": "The Expansionist",
                "role": "Busca oportunidades de acessórios, modificadores ocultos e sinergias que possam ter sido completamente ignorados na proposta base."
            },
            {
                "id": "The Outsider",
                "role": "Analisa o problema bruto de recuo e mobilidade com olhos totalmente limpos, livres de viés, preferências ou metas pré-existentes."
            },
            {
                "id": "The Executor",
                "role": "Foca nos passos puramente práticos e imediatos de implementação (ex: como controlar o recuo na mão, padrões de spray e tuning)."
            }
        ]

    def run_council_audit(self, weapon_name, proposed_build, ai_response):
        """Simulação de auditoria com reordenação aleatória para revisão entre pares e síntese final do Chairman."""
        print(f"\n=== INICIANDO AUDITORIA DO CONSELHO TÉCNICO para {weapon_name} ===")
        print(f"Build Proposta: {proposed_build}")
        
        # Reorganiza os bots aleatoriamente para revisão cega (Peer Review)
        shuffled_bots = list(self.bots)
        random.shuffle(shuffled_bots)
        
        audit_results = []
        print("\n--- FASE DE REVISÃO ENTRE PARES (Ordem Aleatória) ---")
        for i, bot in enumerate(shuffled_bots, 1):
            print(f"🤖 Bot {i}. {bot['id']} - Analisando...")
            # Na sua instância com chaves de API conectadas, cada bot chamará um LLM com sua persona
            bot_analysis = f"Análise prática simulada pelo bot [{bot['id']}]: focado em {bot['role']}."
            audit_results.append({
                "bot_name": bot["id"],
                "analysis": bot_analysis
            })
        
        # Síntese final feita pelo Chairman
        print("\n--- SÍNTESE FINAL DO CHAIRMAN ---")
        chairman_summary = f"Eu, o Chairman, analisei as perspectivas dos 4 bots revisores sobre a build da {weapon_name}. Recomendo como próximo passo imediato..."
        print(chairman_summary)
        
        return {
            "reviews": audit_results,
            "chairman_synthesis": chairman_summary
        }

if __name__ == "__main__":
    sys = RedsecSystem()
    council = TechnicalCouncil()
    
    # Adiciona o novo Cano Crio ao banco de dados
    cano_crio = {
        "id": "cano_crio_20pts",
        "name": "Cano Crio",
        "slot": "Cano",
        "effects": json.dumps({"reducao_calor": "máxima", "cadencia": "+5%", "custo": 20}),
        "description": "Cano criogênico que reduz drasticamente o calor gerado durante disparos prolongados, permitindo cadência aumentada sem overheating.",
        "source_url": "https://battlefield.fandom.com/wiki/Attachments"
    }
    sys.add_attachment(cano_crio)
    
    # Adiciona o Cano Estendido atualizado (5 pontos)
    cano_estendido = {
        "id": "cano_estendido_5pts",
        "name": "Cano Estendido",
        "slot": "Cano",
        "effects": json.dumps({"velocidade_projetil": "+25%", "alcance_3d": "+20%", "custo": 5}),
        "description": "Cano estendido padrão que aumenta velocidade do projétil e alcance efetivo.",
        "source_url": "https://battlefield.fandom.com/wiki/Attachments"
    }
    sys.add_attachment(cano_estendido)
    
    council.run_council_audit("KORD 6P67", "Silenciador + Cano Pesado", "Resposta base da IA...")
    print("\nSistema REDSEC portátil atualizado com as novas regras do Conselho Técnico!")
    print("Cano Crio (20pts) adicionado ao banco de dados.")
    print("Cano Estendido atualizado para 5 pontos.")
