import type { ICredentialTestFunction, ICredentialType, INodeProperties } from 'n8n-workflow';
import { IobrokerConnection } from '../nodes/Iobroker/iobrokerConnection';

export class IoBrokerApi implements ICredentialType {
	name = 'iobrokerApi';
	icon = 'file:ioBroker.svg' as const;

	displayName = 'ioBroker Admin API';

	documentationUrl = 'https://www.iobroker.net/';

	properties: INodeProperties[] = [
		{
			displayName: 'Protocol',
			name: 'protocol',
			required: true,
			type: 'options',
			options: [
				{ name: 'HTTP', value: 'http' },
				{ name: 'HTTPS', value: 'https' },
			],
			default: 'http',
			description: 'Protocol used by the ioBroker Admin instance',
		},
		{
			displayName: 'Host',
			name: 'host',
			required: true,
			type: 'string',
			default: '',
			placeholder: 'localhost',
			description: 'Hostname or IP address of the ioBroker Admin instance',
		},
		{
			displayName: 'Port',
			name: 'port',
			required: true,
			type: 'number',
			default: 8081,
			description: 'Port of the ioBroker Admin instance',
		},
		{
			displayName: 'Username',
			name: 'username',
			type: 'string',
			default: '',
			description: 'Optional ioBroker username when Admin authentication is enabled',
		},
		{
			displayName: 'Password',
			name: 'password',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Optional ioBroker password when Admin authentication is enabled',
		},
	];

	test: ICredentialTestFunction = async (credential) => {
		const credentials = credential.data ?? {};
		const connection = new IobrokerConnection();
		try {
			await connection.test(
				credentials.host as string,
				credentials.port as number,
				credentials.username as string,
				credentials.password as string,
				credentials.protocol as 'http' | 'https',
			);
			return { status: 'OK', message: 'Connection successful!' };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return { status: 'Error', message: `Connection error: ${message}` };
		} finally {
			connection.destroy();
		}
	};
}
