import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as api from '../index.mjs';
test('public package source and dependency boundary',()=>{const unit=api.raise("div{color:red}",{filename:'public-example.css'});assert.equal(unit.dialect,"css");assert.equal(unit.source,"div{color:red}");});
