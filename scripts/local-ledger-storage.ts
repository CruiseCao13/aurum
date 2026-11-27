import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import type {LedgerSession,LedgerStatement,LedgerStorage} from '../src/server/ledger-storage.ts';

class LocalStatement implements LedgerStatement {
  private readonly connection:DatabaseSync;
  private readonly query:string;
  private readonly values:SQLInputValue[];
  constructor(connection:DatabaseSync,query:string,values:SQLInputValue[]=[]) {
    this.connection=connection;this.query=query;this.values=values;
  }
  bind(...values:SQLInputValue[]) {return new LocalStatement(this.connection,this.query,values);}
  read<T>() {return this.connection.prepare(this.query).all(...this.values) as T[];}
  async all<T>() {return {results:this.read<T>()};}
  async first<T>(column?:string) {
    const row=this.read<Record<string,T>>()[0];
    return row ? column===undefined?row as T:row[column]??null : null;
  }
}
export class LocalLedgerStorage implements LedgerStorage {
  private readonly db:DatabaseSync;
  constructor(path:string) {
    this.db=new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys=ON');
  }
  execute(sql:string) {this.db.exec(sql);}
  close() {this.db.close();}
  withSession():LedgerSession {
    return {
      prepare:sql=>new LocalStatement(this.db,sql),
      batch:async <T>(statements:LedgerStatement[])=>{
        this.db.exec('BEGIN IMMEDIATE');
        try {
          const results=statements.map(statement=>{
            if(!(statement instanceof LocalStatement)) throw new Error('foreign_statement');
            return {results:statement.read<T>()};
          });
          this.db.exec('COMMIT');
          return results;
        } catch(error) {
          this.db.exec('ROLLBACK');
          throw error;
        }
      }
    };
  }
}
