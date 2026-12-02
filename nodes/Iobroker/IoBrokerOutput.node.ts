import {
  NodeOperationError,
  type IExecuteFunctions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
  NodeApiError,
  NodeConnectionTypes,
  ICredentialTestFunctions,
  INodeCredentialTestResult,
  ICredentialsDecrypted,
  IDataObject,
  ILoadOptionsFunctions,
  INodePropertyOptions,
  type JsonObject,
} from 'n8n-workflow';
import { IobrokerConnection } from './iobrokerConnection';
import { addVersionedOperationProperties } from './versionedOperations';

export class IoBrokerOutput implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'ioBroker Output',
    name: 'ioBrokerOutput',
    subtitle:
      '={{($parameter["operation"] || $parameter["type"]) + ($parameter["oid"] ? " - " + $parameter["oid"] : "")}}',
    group: ['output'],
    icon: { light: 'file:ioBroker.svg', dark: 'file:ioBroker.dark.svg' },
    version: [1, 2],
    defaultVersion: 2,
    description: 'Write ioBroker states, objects, and log messages',
    defaults: {
      name: 'ioBroker Output',
    },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [
      {
        name: 'iobrokerApi',
        required: true,
        testedBy: 'iobrokerConnectionTest',
      },
    ],
    usableAsTool: true,
    properties: [
      {
        displayName: 'Type',
        noDataExpression: true,
        name: 'type',
        type: 'options',
        default: 'state',
        required: true,
        displayOptions: { show: { '@version': [1] } },
        options: [
          {
            name: 'State',
            value: 'state',
            description: 'Write to state',
            action: 'Write to state',
          },
          {
            name: 'Object',
            value: 'object',
            description: 'Write to object',
            action: 'Write to object',
          },
          {
            name: 'Logs',
            value: 'log',
            description: 'Write to logs',
            action: 'Write to logs',
          },
        ],
        description: 'Write a state, object, or log message',
      },
      {
        displayName: 'Operation',
        noDataExpression: true,
        name: 'operation',
        type: 'options',
        default: 'state',
        required: true,
        displayOptions: { show: { '@version': [2] } },
        options: [
          { name: 'State', value: 'state', description: 'Write to state', action: 'Write to state' },
          { name: 'Object', value: 'object', description: 'Write to object', action: 'Write to object' },
          { name: 'Logs', value: 'log', description: 'Write to logs', action: 'Write to logs' },
        ],
      },
      {
        displayName: 'Object ID',
        name: 'oid',
        type: 'string',
        default: '',
        required: true,
        placeholder: 'e.g. 0_userdata.0.myState',
        description: 'ID of the ioBroker state or object to write',
        displayOptions: {
          show: {
            type: ['state', 'object', 'file'],
          },
        },
      },
      {
        displayName: 'File Name',
        name: 'fileName',
        type: 'string',
        default: '',
        required: true,
        placeholder: 'File name',
        description: 'Like main/vis-views.JSON',
        displayOptions: {
          show: {
            type: ['file'],
          },
        },
      },
      {
        displayName: 'Value',
        name: 'val',
        type: 'string',
        default: '',
        required: true,
        placeholder: 'Value or JSON object',
      },
      {
        displayName: 'Log Level',
        name: 'level',
        type: 'options',
        default: 'info',
        options: [
          {
            name: 'Info',
            value: 'info',
          },
          {
            name: 'Debug',
            value: 'debug',
          },
          {
            name: 'Warning',
            value: 'warn',
          },
          {
            name: 'Error',
            value: 'error',
          },
        ],
        displayOptions: {
          show: {
            type: ['log'],
          },
        },
      },
    ],
  };

  constructor() {
    addVersionedOperationProperties(this.description);
  }
  retryOnFail = false;

  methods = {
    loadOptions: {
      async getInstances(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
        const credentials = await this.getCredentials('iobrokerApi');
        const iobConnection = new IobrokerConnection();
        try {
          await iobConnection.connect(
            credentials.host as string,
            credentials.port as number,
            credentials.username as string,
            credentials.password as string,
            credentials.protocol as 'http' | 'https',
          );
          return await iobConnection.getInstances();
        } finally {
          iobConnection.destroy();
        }
      },
    },
    credentialTest: {
      async iobrokerConnectionTest(
        this: ICredentialTestFunctions,
        credential: ICredentialsDecrypted,
      ): Promise<INodeCredentialTestResult> {
        const credentials = credential.data as IDataObject;
        const iobConnection = new IobrokerConnection();
        try {
          await iobConnection.test(
            credentials.host as string,
            credentials.port as number,
            credentials.username as string,
            credentials.password as string,
            credentials.protocol as 'http' | 'https',
          );
        } catch (error) {
          const message = `Connection error: ${error.message}`;
          return {
            status: 'Error',
            message,
          };
        } finally {
          iobConnection.destroy();
        }
        return {
          status: 'OK',
          message: 'Connection successful!',
        };
      },
    },
  };

  // The function below is responsible for actually doing whatever this node
  // is supposed to do. In this case, we're just appending the `myString` property
  // with whatever the user has entered.
  // You can make async calls and use `await`.
  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    //console.log('io node execute');
    const credentials = await this.getCredentials('iobrokerApi');
    const iobConnection = new IobrokerConnection();
    try {
      await iobConnection.connect(
        credentials.host as string,
        credentials.port as number,
        credentials.username as string,
        credentials.password as string,
        credentials.protocol as 'http' | 'https',
      );
    } catch (error) {
      const connectionError = error instanceof Error ? error.message : String(error);
      throw new NodeApiError(this.getNode(), error as JsonObject, {
        message: `ioBroker connection failed: ${connectionError}`,
        description: 'Check the host, port, protocol, and ioBroker credentials.',
      });
    }
    try {
      return await processItems(this, iobConnection);
    } finally {
      iobConnection.destroy();
    }
  }
}

async function processItems(
  ctx: IExecuteFunctions,
  iobConnection: IobrokerConnection,
): Promise<INodeExecutionData[][]> {
  const items = ctx.getInputData();

  let type: 'state' | 'object' | 'file' | 'log' | undefined;
  let val: any = '';
  let oid = '';

  // Iterates over all input items and add the key "myString" with the
  // value the parameter "myString" resolves to.
  // (This could be a different value for each item in case it contains an expression)
  for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
    try {
      type = ctx.getNodeParameter(ctx.getNode().typeVersion >= 2 ? 'operation' : 'type', itemIndex, '') as 'state' | 'object' | 'file' | 'log';
      oid = ctx.getNodeParameter('oid', itemIndex, '') as string;
      val = ctx.getNodeParameter('val', itemIndex, '') as string;

      // Get the value to write based on the type
      if (type === 'object') {
        // For object type, we assume val is a JSON string
        if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
          const jsonValue = JSON.parse(val);
          await iobConnection.setObject(oid, jsonValue);
        } else if (typeof val === 'object' && val !== null) {
          // If val is already an object, we can directly use it
          await iobConnection.setObject(oid, val);
        } else {
          throw new NodeOperationError(
            ctx.getNode(),
            `Value for OID ${oid} must be a valid JSON object.`,
          );
        }
      } else if (type === 'state') {
        // For state type, we assume val is a simple value
        const obj = await iobConnection.getObject(oid);
        if (!obj) {
          throw new NodeOperationError(ctx.getNode(), `Object with OID ${oid} does not exist.`);
        }
        if (obj.type !== 'state') {
          throw new NodeOperationError(ctx.getNode(), `OID ${oid} is not a state object.`);
        }
        if (obj.common?.type === 'number') {
          if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
            // If the value is a JSON object, parse it
            const parsedState = JSON.parse(val);
            if (typeof parsedState.val !== 'number' || !Number.isFinite(parsedState.val)) {
              throw new NodeOperationError(ctx.getNode(), `Value for OID ${oid} must be a number.`);
            }
            await iobConnection.setState(oid, parsedState);
          } else {
            const numberValue = typeof val === 'number' ? val : Number(val);
            if (!Number.isFinite(numberValue)) {
              throw new NodeOperationError(ctx.getNode(), `Value for OID ${oid} must be a finite number.`);
            }
            await iobConnection.setState(oid, { val: numberValue, ack: false });
          }
        } else if (obj.common?.type === 'boolean') {
          if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
            // If the value is a JSON object, parse it
            const parsedState = JSON.parse(val);
            if (typeof parsedState.val !== 'boolean') {
              throw new NodeOperationError(
                ctx.getNode(),
                `Value for OID ${oid} must be a boolean.`,
              );
            }
            await iobConnection.setState(oid, parsedState);
          } else {
            const normalizedValue = typeof val === 'string' ? val.toLowerCase() : val;
            if (normalizedValue !== true && normalizedValue !== false && normalizedValue !== 'true' && normalizedValue !== 'false') {
              throw new NodeOperationError(ctx.getNode(), `Value for OID ${oid} must be true or false.`);
            }
            await iobConnection.setState(oid, { val: normalizedValue === true || normalizedValue === 'true', ack: false });
          }
        } else if (obj.common?.type === 'string') {
          if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
            // If the value is a JSON object, parse it
            const parsedState = JSON.parse(val);
            if (typeof parsedState.val !== 'string') {
              throw new NodeOperationError(ctx.getNode(), `Value for OID ${oid} must be a string.`);
            }
            await iobConnection.setState(oid, parsedState);
          } else {
            await iobConnection.setState(oid, { val: val.toString(), ack: false });
          }
        } else {
          // For other types, we assume val is a simple value
          if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
            // If the value is a JSON object, parse it
            const parsedState = JSON.parse(val);
            await iobConnection.setState(oid, parsedState);
          } else {
            await iobConnection.setState(oid, { val, ack: false });
          }
        }
      } else if (type === 'file') {
        throw new NodeOperationError(
          ctx.getNode(),
          'Writing ioBroker files is not supported. Use State, Object, or Logs instead.',
        );
      } else if (type === 'log') {
        // For log type, we assume val is a string message
        if (typeof val !== 'string') {
          throw new NodeOperationError(ctx.getNode(), `Value for log must be a string.`);
        }
        const level = ctx.getNodeParameter('level', itemIndex, 'info') as ioBroker.LogLevel;
        await iobConnection.log(val, level);
      }
    } catch (error) {
      // This node should never fail, but we want to showcase how
      // to handle errors.
      if (ctx.continueOnFail()) {
        items.push({ json: ctx.getInputData(itemIndex)[0].json, error, pairedItem: itemIndex });
      } else {
        // Adding `itemIndex` allows other workflows to handle this error
        if (error.context) {
          // If the error thrown already contains the context property,
          // only append the itemIndex
          error.context.itemIndex = itemIndex;
          throw new NodeOperationError(ctx.getNode(), error as Error, { itemIndex });
        }
        throw new NodeOperationError(ctx.getNode(), error, {
          itemIndex,
        });
      }
    }
  }

  return [items];
}
